import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { shopHandler } from './mcp.js'
import { api, apiError, inboxAuth, ShopError } from './api.js'
import { openStore } from './store.js'

export function createShop({
  file = process.env.SHOP_DB || '.shop-data/shop.sqlite',
  adminKey = process.env.SHOP_ADMIN_KEY,
  auth = inboxAuth(process.env),
  feedbackEmail = process.env.SHOP_FEEDBACK_EMAIL,
  resendKey = process.env.SHOP_RESEND_API_KEY,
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
  app.post('/api/contact', rateLimit({
    windowMs: 60000, limit: 6, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many messages. Please try again in a minute.' },
  }))
  app.use(express.json({ limit: '64kb' }))
  app.post('/mcp', (req, res) => {
    const handle = toNodeHandler(shopHandler(store, res.locals.origin))
    return handle(req, res, req.body)
  })
  app.all('/mcp', (req, res) => res.set('Allow', 'POST').sendStatus(405))

  app.use('/api', async (req, res) => {
    res.json(await api(store, {
      method: req.method, path: req.path, offset: req.query.offset,
      authorization: req.get('authorization'), body: req.body, auth, adminKey, feedbackEmail, resendKey,
      mcp: res.locals.origin + '/mcp',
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
