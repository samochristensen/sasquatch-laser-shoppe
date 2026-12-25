import express from 'express'
import { createShop } from './app.js'

const app = express()
const shop = createShop()
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; connect-src 'self' https://*.supabase.co; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  })
  next()
})
app.use(shop.middleware)
app.use(express.static('dist'))
const server = app.listen(port, host, error => {
  if (error) {
    console.error('Unable to start shop:', error.message)
    shop.close()
    process.exitCode = 1
    return
  }
  console.log('Shop running at', process.env.PUBLIC_ORIGIN || `http://${host}:${port}`)
})
server.on('close', shop.close)
