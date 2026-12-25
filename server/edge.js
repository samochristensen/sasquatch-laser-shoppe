import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { shopServer } from './mcp.js'
import { api, apiError, ShopError } from './api.js'
import { d1Store } from './d1.js'

const studio = 'https://sasquatchlaser.com'
const headers = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': studio,
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Max-Age': '600',
  'X-Content-Type-Options': 'nosniff',
}
const maxSize = 64 * 1024

// Per-worker burst guard. Drop old counters rather than retaining visitor addresses.
const hits = new Map()
let reset = 0
function rateLimit(req) {
  const now = Date.now()
  if (now >= reset) {
    hits.clear()
    reset = now + 60000
  }
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown'
  const count = (hits.get(ip) || 0) + 1
  if (count > 180) throw new ShopError('Too many requests. Please try again in a minute.', 429)
  hits.set(ip, count)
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
  const adminKey = env.SASQUATCH_ADMIN_KEY
  try {
    const origin = req.headers.get('origin')
    if (origin !== null && origin !== studio) throw new ShopError('Unexpected shop origin.', 403)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    rateLimit(req)
    const url = new URL(req.url)
    const path = url.pathname.replace(/^\/design(?=\/|$)/, '')
    const service = url.origin + '/design'
    if (path === '/mcp') {
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
      const server = shopServer(store, studio)
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: maxSize,
      })
      await server.connect(transport)
      try {
        const message = await body(req)
        if (message?.jsonrpc === '2.0' && message.method === 'server/discover') {
          return Response.json({ jsonrpc: '2.0', id: message.id, result: {
            supportedVersions: ['2026-07-28'], capabilities: { tools: {} },
            serverInfo: { name: 'sasquatch-laser-shoppe', version: '1.0.0' },
          } }, { headers })
        }
        const response = await transport.handleRequest(req, { parsedBody: message })
        const combined = new Headers(response.headers)
        for (const [name, value] of Object.entries(headers)) combined.set(name, value)
        return new Response(response.body, { status: response.status, headers: combined })
      } finally {
        await server.close()
      }
    }
    if (!path.startsWith('/api/')) throw new ShopError('Unknown shop endpoint.', 404)
    const data = await api(store, {
      method: req.method, path: path.slice(4), offset: url.searchParams.get('offset'),
      authorization: req.headers.get('authorization'), body: await body(req),
      adminKey, mcp: service + '/mcp',
    })
    return Response.json(data, { headers })
  } catch (error) {
    const { message, status } = apiError(error)
    return Response.json({ error: message }, { status, headers })
  }
}
