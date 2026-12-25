import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { dirname } from 'node:path'
import { mkdirSync } from 'node:fs'
import { ShopError } from './api.js'

const day = 86400000

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS carts (
      key TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL,
      reference TEXT UNIQUE, customer TEXT, reviewed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS designs (
      id TEXT PRIMARY KEY, proof TEXT UNIQUE NOT NULL, created INTEGER NOT NULL,
      design TEXT NOT NULL, quantity INTEGER NOT NULL, cart TEXT REFERENCES carts(key) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS designs_cart ON designs(cart, created);
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL, created INTEGER NOT NULL,
      contact TEXT NOT NULL, reviewed INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS message_dates ON messages(created);
  `)

  function write(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function expire() {
    db.prepare('DELETE FROM designs WHERE cart IS NULL AND created < ?').run(Date.now() - day)
    db.prepare('DELETE FROM carts WHERE reference IS NULL AND updated < ?').run(Date.now() - 30 * day)
  }
  expire()
  const cleanup = setInterval(expire, 3600000)
  cleanup.unref()

  function items(key) {
    return db.prepare('SELECT proof, design, quantity FROM designs WHERE cart = ? ORDER BY rowid').all(key)
      .map(row => ({ ...JSON.parse(row.design), quantity: row.quantity, proof: row.proof }))
  }

  function cart(key) {
    const row = db.prepare('SELECT revision, reference FROM carts WHERE key = ?').get(key)
    if (!row) throw new ShopError('Cart not found. Check your private link or start a new cart.', 404)
    return { ...row, items: items(key) }
  }

  function edit(key, revision, change) {
    return write(() => {
      const current = cart(key)
      if (current.reference || current.revision !== revision) {
        throw new ShopError('Your cart changed. Review the latest version and try again.', 409)
      }
      change(current)
      db.prepare('UPDATE carts SET revision = revision + 1, updated = ? WHERE key = ?').run(Date.now(), key)
      return cart(key)
    })
  }

  return {
    close() {
      clearInterval(cleanup)
      db.close()
    },
    preview(design) {
      const id = randomUUID()
      const proof = randomUUID()
      db.prepare('INSERT INTO designs (id, proof, created, design, quantity) VALUES (?,?,?,?,?)')
        .run(id, proof, Date.now(), JSON.stringify(design), design.quantity)
      return { id, proof }
    },
    proof(token) {
      const row = db.prepare('SELECT design, cart FROM designs WHERE proof = ? AND (cart IS NOT NULL OR created >= ?)')
        .get(token, Date.now() - day)
      if (!row) throw new ShopError('Preview not found or expired. Ask your agent for a new preview.', 404)
      return { design: JSON.parse(row.design), submitted: !!row.cart }
    },
    submit(id, key) {
      return write(() => {
        const row = db.prepare('SELECT cart, created FROM designs WHERE id = ?').get(id)
        if (!row || (!row.cart && row.created < Date.now() - day)) throw new ShopError('Unknown or expired draft. Preview it again.')
        if (row.cart && key && row.cart !== key) throw new ShopError('This draft was submitted to a different cart. Check the draft and cart with the customer.')
        if (row.cart) return row.cart // A retry must never add a second copy.
        if (!key) {
          key = randomUUID()
          db.prepare('INSERT INTO carts (key, updated) VALUES (?,?)').run(key, Date.now())
        }
        const current = cart(key)
        if (current.reference) throw new ShopError('This cart was already sent. Omit cartKey to start a new one.')
        if (current.items.length >= 20) throw new ShopError('Cart full. Start a new cart for more than 20 designs.')
        db.prepare('UPDATE designs SET cart = ? WHERE id = ?').run(key, id)
        db.prepare('UPDATE carts SET revision = revision + 1, updated = ? WHERE key = ?').run(Date.now(), key)
        return key
      })
    },
    cart,
    update(key, { revision, proof, quantity }) {
      return edit(key, revision, () => {
        const result = quantity === 0
          ? db.prepare('DELETE FROM designs WHERE proof = ? AND cart = ?').run(proof, key)
          : db.prepare('UPDATE designs SET quantity = ? WHERE proof = ? AND cart = ?').run(quantity, proof, key)
        if (!result.changes) throw new ShopError('Design not found.', 404)
      })
    },
    request(key, { revision, ...customer }) {
      return edit(key, revision, current => {
        if (!current.items.length) throw new ShopError('Add a design before requesting a quote.')
        const reference = 'SL-' + randomUUID().slice(0, 8).toUpperCase()
        db.prepare('UPDATE carts SET reference = ?, customer = ? WHERE key = ?').run(reference, JSON.stringify(customer), key)
      })
    },
    addMessage({ id, ...contact }) {
      db.prepare('INSERT INTO messages (id, created, contact) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING')
        .run(id, Date.now(), JSON.stringify(contact))
    },
    messages(offset) {
      return db.prepare('SELECT * FROM messages ORDER BY created DESC, rowid DESC LIMIT 11 OFFSET ?')
        .all(offset).map(row => ({
          id: row.id, date: row.created, contact: JSON.parse(row.contact), reviewed: !!row.reviewed,
        }))
    },
    reviewMessage(id, reviewed) {
      if (!db.prepare('UPDATE messages SET reviewed = ? WHERE id = ?').run(Number(reviewed), id).changes) {
        throw new ShopError('Message not found.', 404)
      }
    },
    requests(offset) {
      return db.prepare('SELECT * FROM carts WHERE reference IS NOT NULL ORDER BY updated DESC, rowid DESC LIMIT 10 OFFSET ?')
        .all(offset).map(row => ({
          reference: row.reference, customer: JSON.parse(row.customer), date: row.updated,
          reviewed: !!row.reviewed, items: items(row.key),
        }))
    },
    review(reference, reviewed) {
      if (!db.prepare('UPDATE carts SET reviewed = ? WHERE reference = ?').run(Number(reviewed), reference).changes) {
        throw new ShopError('Request not found.', 404)
      }
    },
  }
}
