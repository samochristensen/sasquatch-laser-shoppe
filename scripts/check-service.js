// Hosted runs remove the temporary item, leaving an empty expiring cart.
// Only the local test environment receives a quote.
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Client as CurrentClient, StreamableHTTPClientTransport as CurrentTransport } from '@modelcontextprotocol/client'

const service = process.argv[2]
const domain = 'https://sasquatchlaser.com'
const local = new URL(service).hostname === '127.0.0.1'

async function api(path, key, method = 'GET', body, expected = 200) {
  const headers = { Origin: domain }
  if (key) headers.Authorization = 'Bearer ' + key
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(service + '/api/' + path, { headers, method, body: JSON.stringify(body) })
  assert.equal(response.status, expected, path + ' returned HTTP ' + response.status)
  assert.equal(response.headers.get('access-control-allow-origin'), domain)
  return response.json()
}

const studio = await api('studio')
assert.equal(studio.mcp, service + '/mcp')
// Optional separate front door. Prove that it shares drafts and carts with the service.
const mcp = process.argv[3] || studio.mcp
const get = await fetch(mcp, { redirect: 'manual' })
assert.equal(get.status, 405, 'MCP must accept POST directly without redirecting clients')
assert.equal(get.headers.get('allow'), 'POST')
assert.equal((await fetch(mcp, { headers: { Origin: 'https://other.example' } })).status, 403)
const options = await fetch(service + '/api/cart', {
  method: 'OPTIONS', headers: { Origin: domain, 'Access-Control-Request-Method': 'PATCH',
    'Access-Control-Request-Headers': 'authorization, content-type' },
})
assert.ok(options.ok)
assert.match(options.headers.get('access-control-allow-methods'), /PATCH/)
await api('requests', null, 'GET', undefined, 401)
await api('feedback', null, 'POST', {}, 401)
await api('messages', null, 'GET', undefined, 401)
await api('messages', null, 'PATCH', {}, 401)
await api('contact', null, 'POST', {}, 400)
// SDK defaults can still select initialize, silently missing broken server/discover paths.
const current = new CurrentClient({ name: 'shop-discovery-check', version: '1.0.0' }, {
  versionNegotiation: { mode: { pin: '2026-07-28' } },
})
try {
  await current.connect(new CurrentTransport(new URL(mcp)))
  assert.equal(current.getProtocolEra(), 'modern')
  assert.deepEqual((await current.listTools()).tools.map(t => t.name), ['get_constraints', 'preview_design', 'submit_design'])
  const limits = await current.callTool({ name: 'get_constraints', arguments: {} })
  assert.equal(limits.structuredContent.provisional, true)
  console.log('Modern discovery, tool list and constraints verified.')
} finally {
  await current.close()
}
const client = new Client({ name: 'shop-deployment-check', version: '1.0.0' })
async function tool(name, args, error = false) {
  const response = await client.callTool({ name, arguments: args })
  assert.equal(!!response.isError, error, name + ' unexpected result' + (response.isError ? ': ' + response.content[0].text : ''))
  return response.structuredContent
}
await client.connect(new StreamableHTTPClientTransport(new URL(mcp)))
try {
  const tools = (await client.listTools()).tools.map(t => t.name)
  assert.deepEqual(tools, ['get_constraints', 'preview_design', 'submit_design'])
  const limits = await tool('get_constraints', {})
  assert.equal(limits.provisional, true)
  assert.deepEqual(limits.products.map(p => p.laser), ['CO2', 'fiber', 'fiber'])
  assert.ok(limits.products.every(p => p.reference.startsWith(domain + '/images/')))
  console.log('MCP connected. Three tools and provisional limits for all three products verified.')
  const sample = { product: 'earrings', material: 'brass', title: 'Deployment check', quantity: 1, artwork: limits.examples }
  const { draftId, previewUrl } = await tool('preview_design', sample)
  assert.ok(previewUrl.startsWith(domain + '/studio.html#proof='))
  const proof = previewUrl.split('=')[1]
  assert.deepEqual((await api('proof', proof)).design, sample)
  await tool('submit_design', { draftId, confirmed: false }, true)
  const submit = () => tool('submit_design', { draftId, confirmed: true })
  const [a, b] = await Promise.all([submit(), submit()])
  assert.equal(a.cartKey, b.cartKey)
  const key = a.cartKey
  assert.equal(a.cartUrl, domain + '/studio.html#cart=' + key)
  const cart = await api('cart', key)
  assert.equal(cart.items.length, 1)
  const edit = { revision: cart.revision, proof, quantity: 2 }
  const changed = await api('cart', key, 'PATCH', edit)
  assert.equal(changed.items[0].quantity, 2)
  await api('cart', key, 'PATCH', edit, 409)
  console.log('Preview, approval, concurrent retries, saved cart and stale edit rejection verified.')
  if (local) {
    const owner = 'playwright-private-inbox-key'
    const message = {
      id: crypto.randomUUID(), name: 'Local test', email: 'test@example.org', topic: 'gift',
      piece: 'Custom Hat Patches', details: 'Small batch of ten hats',
    }
    const contact = () => api('contact', null, 'POST', message)
    assert.deepEqual(await Promise.all([contact(), contact()]), [{ sent: true }, { sent: true }])
    const messages = async () => (await api('messages', owner)).messages.filter(row => row.id === message.id)
    const saved = await messages()
    assert.equal(saved.length, 1)
    assert.equal(saved[0].contact.details, message.details)
    assert.equal(saved[0].reviewed, false)
    await api('messages', owner, 'PATCH', { id: message.id, reviewed: true })
    assert.equal((await messages())[0].reviewed, true)
    console.log('Local message, concurrent retry and read status verified.')
    const receipt = await api('quote', key, 'POST', {
      revision: changed.revision, name: 'Local test', email: 'test@example.org', notes: 'Test',
    })
    assert.match(receipt.reference, /^SL-/)
    assert.ok(!receipt.customer)
    const requests = await api('requests', owner)
    assert.equal(requests[0].reference, receipt.reference)
    assert.equal(requests[0].items[0].quantity, 2)
    await api('requests', owner, 'PATCH', { reference: receipt.reference, reviewed: true })
    assert.equal((await api('requests', owner))[0].reviewed, true)
    console.log('Local quote, private inbox and review verified.')
  } else {
    const empty = await api('cart', key, 'PATCH', { revision: changed.revision, proof, quantity: 0 })
    assert.equal(empty.items.length, 0)
    console.log('Test item removed. No quote sent.')
  }
} finally {
  await client.close()
}
