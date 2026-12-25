import { ShopError } from './api.js'

const day = 86400000
const missing = () => new ShopError('Cart not found. Check your private link or start a new cart.', 404)
const conflict = () => new ShopError('Your cart changed. Review the latest version and try again.', 409)

export function d1Store(db) {
  const stmt = (text, ...args) => db.prepare(text).bind(...args)
  const items = rows => rows.filter(r => r.proof).map(r => ({ ...JSON.parse(r.design), quantity: r.quantity, proof: r.proof }))

  function snapshot(key, now) {
    return stmt(`SELECT c.revision, c.reference, d.design, d.quantity, d.proof FROM carts c
      LEFT JOIN designs d ON d.cart = c.key WHERE c.key = ? AND (c.reference IS NOT NULL OR c.updated >= ?)
      ORDER BY d.created, d.rowid`, key, now - 30 * day)
  }

  function readCart({ results }) {
    if (!results.length) throw missing()
    const { revision, reference } = results[0]
    return { revision, reference, items: items(results) }
  }

  return {
    async preview(design) {
      const now = Date.now()
      const id = crypto.randomUUID()
      const proof = crypto.randomUUID()
      await db.batch([
        stmt('DELETE FROM designs WHERE cart IS NULL AND created < ?', now - day),
        stmt('DELETE FROM carts WHERE reference IS NULL AND updated < ?', now - 30 * day),
        stmt('INSERT INTO designs (id, proof, created, design, quantity) VALUES (?,?,?,?,?)',
          id, proof, now, JSON.stringify(design), design.quantity),
      ])
      return { id, proof }
    },
    async proof(token) {
      const now = Date.now()
      const row = await stmt(`SELECT d.design, d.cart FROM designs d LEFT JOIN carts c ON c.key = d.cart
        WHERE d.proof = ? AND ((d.cart IS NULL AND d.created >= ?) OR c.reference IS NOT NULL OR c.updated >= ?)`,
        token, now - day, now - 30 * day).first()
      if (!row) throw new ShopError('Preview not found or expired. Ask your agent for a new preview.', 404)
      return { design: JSON.parse(row.design), submitted: !!row.cart }
    },
    async submit(id, requestedKey) {
      const key = requestedKey || crypto.randomUUID()
      const now = Date.now()
      const mutation = crypto.randomUUID()
      const statements = []
      if (!requestedKey) statements.push(stmt(`INSERT INTO carts (key, updated)
        SELECT ?, ? FROM designs WHERE id = ? AND cart IS NULL AND created >= ?`, key, now, id, now - day))
      // D1 runs a batch atomically. Only this attempt's successful assignment bumps the revision.
      statements.push(
        stmt(`UPDATE designs SET cart = ?, mutation = ? WHERE id = ? AND cart IS NULL AND created >= ?
          AND EXISTS (SELECT 1 FROM carts WHERE key = ? AND reference IS NULL AND updated >= ?)
          AND (SELECT count(*) FROM designs WHERE cart = ?) < 20`, key, mutation, id, now - day, key, now - 30 * day, key),
        stmt(`UPDATE carts SET updated = ?, revision = revision + 1 WHERE key = ?
          AND EXISTS (SELECT 1 FROM designs WHERE id = ? AND mutation = ?)`, now, key, id, mutation),
        stmt(`SELECT d.cart, c.key, c.reference FROM designs d LEFT JOIN carts c ON c.key = ?
          AND (c.reference IS NOT NULL OR c.updated >= ?) WHERE d.id = ? AND (d.cart IS NOT NULL OR d.created >= ?)`,
          key, now - 30 * day, id, now - day),
      )
      const row = (await db.batch(statements)).at(-1).results[0]
      if (!row) throw new ShopError('Unknown or expired draft. Preview it again.')
      if (row.cart && requestedKey && row.cart !== requestedKey) throw new ShopError('This draft was submitted to a different cart.')
      if (row.cart) return row.cart
      if (!row.key) throw missing()
      if (row.reference) throw new ShopError('This cart was already sent. Omit cartKey to start a new one.')
      throw new ShopError('Cart full. Start a new cart for more than 20 designs.')
    },
    async cart(key) {
      return readCart(await snapshot(key, Date.now()).all())
    },
    async update(key, { revision, proof, quantity }) {
      const now = Date.now()
      const mutation = crypto.randomUUID()
      // A missing item, stale revision or locked cart leaves the entire batch unchanged.
      const [change, , , after] = await db.batch([
        stmt(`UPDATE designs SET mutation = ?, quantity = ? WHERE cart = ? AND proof = ?
          AND EXISTS (SELECT 1 FROM carts WHERE key = ? AND revision = ? AND reference IS NULL AND updated >= ?)`,
          mutation, quantity, key, proof, key, revision, now - 30 * day),
        stmt(`UPDATE carts SET updated = ?, revision = revision + 1 WHERE key = ?
          AND EXISTS (SELECT 1 FROM designs WHERE proof = ? AND mutation = ?)`, now, key, proof, mutation),
        stmt('DELETE FROM designs WHERE proof = ? AND mutation = ? AND quantity = 0', proof, mutation),
        snapshot(key, now),
      ])
      const cart = readCart(after)
      if (!change.meta.changes) {
        if (cart.reference || cart.revision !== revision) throw conflict()
        throw new ShopError('Design not found.', 404)
      }
      return cart
    },
    async request(key, { revision, ...customer }) {
      const now = Date.now()
      const ref = 'SL-' + crypto.randomUUID().slice(0, 8).toUpperCase()
      const [change, after] = await db.batch([
        stmt(`UPDATE carts SET reference = ?, customer = ?, revision = revision + 1, updated = ?
          WHERE key = ? AND reference IS NULL AND revision = ? AND updated >= ?
          AND EXISTS (SELECT 1 FROM designs WHERE cart = ?)`,
          ref, JSON.stringify(customer), now, key, revision, now - 30 * day, key),
        snapshot(key, now),
      ])
      const cart = readCart(after)
      if (!change.meta.changes) {
        if (cart.reference || cart.revision !== revision) throw conflict()
        throw new ShopError('Add a design before requesting a quote.')
      }
      return cart
    },
    async addMessage({ id, ...contact }) {
      await stmt('INSERT INTO messages (id, created, contact) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
        id, Date.now(), JSON.stringify(contact)).run()
    },
    async messages(offset) {
      const { results } = await stmt('SELECT * FROM messages ORDER BY created DESC, rowid DESC LIMIT 11 OFFSET ?', offset).all()
      return results.map(row => ({
        id: row.id, date: row.created, contact: JSON.parse(row.contact), reviewed: !!row.reviewed,
      }))
    },
    async reviewMessage(id, reviewed) {
      const result = await stmt('UPDATE messages SET reviewed = ? WHERE id = ?', Number(reviewed), id).run()
      if (!result.meta.changes) throw new ShopError('Message not found.', 404)
    },
    async requests(offset) {
      const { results } = await stmt(`WITH page AS (
        SELECT * FROM carts WHERE reference IS NOT NULL ORDER BY updated DESC, key LIMIT 10 OFFSET ?)
        SELECT p.reference, p.customer, p.updated, p.reviewed, d.proof, d.design, d.quantity
        FROM page p JOIN designs d ON p.key = d.cart ORDER BY p.updated DESC, p.key, d.created, d.rowid`, offset).all()
      const byRef = new Map()
      for (const row of results) {
        if (!byRef.has(row.reference)) byRef.set(row.reference, {
          reference: row.reference, customer: JSON.parse(row.customer), date: row.updated, reviewed: !!row.reviewed, items: [],
        })
        byRef.get(row.reference).items.push(...items([row]))
      }
      return [...byRef.values()]
    },
    async review(reference, reviewed) {
      const result = await stmt('UPDATE carts SET reviewed = ? WHERE reference = ?', Number(reviewed), reference).run()
      if (!result.meta.changes) throw new ShopError('Request not found.', 404)
    },
  }
}
