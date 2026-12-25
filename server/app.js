import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { shopServer } from './mcp.js'
import { api, apiError, ShopError } from './api.js'
import { openStore } from './store.js'

function mcpHandler(store) {
  return async (req, res) => {
    const server = shopServer(store, res.locals.origin)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => server.close())
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  }
}

export function createShop({
  file = process.env.SHOP_DB || '.shop-data/shop.sqlite',
  adminKey = process.env.SHOP_ADMIN_KEY,
  publicOrigin = process.env.PUBLIC_ORIGIN,
} = {}) {
  const store = openStore(file)
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const host = req.get('host')
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    const origin = publicOrigin ? new URL(publicOrigin).origin : local && 'http://' + host
    if (!origin || new URL(origin).host !== host || (req.get('origin') && req.get('origin') !== origin)) {
      throw new ShopError('Unexpected shop origin.', 403)
    }
    res.locals.origin = origin
    next()
  })
  app.use(rateLimit({
    windowMs: 60000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a minute.' },
  }))
  app.use(express.json({ limit: '64kb' }))
  app.post('/mcp', mcpHandler(store))
  app.all('/mcp', (req, res) => res.set('Allow', 'POST').sendStatus(405))

  app.use('/api', async (req, res) => {
    res.json(await api(store, {
      method: req.method, path: req.path, offset: req.query.offset,
      authorization: req.get('authorization'), body: req.body, adminKey, mcp: res.locals.origin + '/mcp',
    }))
  })
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    const { status, message } = apiError(error)
    res.status(status).json({ error: message })
  })

  function middleware(req, res, next) {
    if (/^\/(api|mcp)(\/|\?|$)/.test(req.url)) app(req, res)
    else next()
  }
  return { middleware, close: store.close }
}
