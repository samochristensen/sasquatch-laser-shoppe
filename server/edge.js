import { shopHandler } from './mcp.js'
import { api, apiError, inboxAuth, ShopError } from './api.js'
import { d1Store } from './d1.js'

const studio = 'https://sasquatchlaser.com'
const headers = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': studio,
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name',
  'Access-Control-Max-Age': '600',
  'X-Content-Type-Options': 'nosniff',
}
const maxSize = 64 * 1024

// Per-worker burst guard. Drop old counters rather than retaining visitor addresses.
const hits = new Map()
let reset = 0
function rateLimit(req, isContact) {
  const now = Date.now()
  if (now >= reset) {
    hits.clear()
    reset = now + 60000
  }
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown'
  const counts = hits.get(ip) || { total: 0, messages: 0 }
  hits.set(ip, counts)
  if (++counts.total > 180) throw new ShopError('Too many requests. Please try again in a minute.', 429)
  if (isContact && ++counts.messages > 6) throw new ShopError('Too many messages. Please try again in a minute.', 429)
}

async function body(req) {
  if (!req.body) return undefined
  if (Number(req.headers.get('content-length')) > maxSize) throw new ShopError('Keep the design under 64 KB.', 413)
  const reader = req.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxSize) {
      await reader.cancel()
      throw new ShopError('Keep the design under 64 KB.', 413)
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode())
  } catch {
    throw new ShopError('Invalid JSON.')
  }
}

export async function serveShop(req, env) {
  const store = d1Store(env.DB)
  try {
    const origin = req.headers.get('origin')
    if (origin !== null && origin !== studio) throw new ShopError('Unexpected shop origin.', 403)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    const url = new URL(req.url)
    const path = url.pathname.replace(/^\/design(?=\/|$)/, '')
    rateLimit(req, path === '/api/contact' && req.method === 'POST')
    const service = url.origin + '/design'
    if (path === '/mcp') {
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
      const response = await shopHandler(store, studio).fetch(req)
      const combined = new Headers(response.headers)
      for (const [name, value] of Object.entries(headers)) combined.set(name, value)
      return new Response(response.body, { status: response.status, headers: combined })
    }
    if (!path.startsWith('/api/')) throw new ShopError('Unknown shop endpoint.', 404)
    const data = await api(store, {
      method: req.method, path: path.slice(4), offset: url.searchParams.get('offset'),
      authorization: req.headers.get('authorization'), body: await body(req),
      auth: inboxAuth(env), mcp: service + '/mcp',
      feedbackEmail: env.SHOP_FEEDBACK_EMAIL, resendKey: env.SHOP_RESEND_API_KEY,
      adminKey: url.hostname === '127.0.0.1' ? env.SASQUATCH_ADMIN_KEY : undefined,
    })
    return Response.json(data, { headers })
  } catch (error) {
    const { message, status } = apiError(error)
    return Response.json({ error: message }, { status, headers })
  }
}
