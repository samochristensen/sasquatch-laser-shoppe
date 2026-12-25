import { defineConfig, loadEnv } from 'vite'
import { createShop } from './server/app.js'
import { inboxAuth } from './server/api.js'

function mountShop(server) {
  const config = loadEnv(server.config.mode, server.config.envDir, 'SHOP_')
  const shop = createShop({
    adminKey: config.SHOP_ADMIN_KEY, auth: inboxAuth(config),
    feedbackEmail: config.SHOP_FEEDBACK_EMAIL, resendKey: config.SHOP_RESEND_API_KEY,
  })
  server.middlewares.use(shop.middleware)
  server.httpServer?.once('close', shop.close)
}

export default defineConfig({
  base: './',
  plugins: [{ name: 'laser-shop', configureServer: mountShop, configurePreviewServer: mountShop }],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.shop-data/**', '**/*.sqlite*'] },
    watch: { ignored: ['**/.shop-data/**'] },
  },
  build: {
    rollupOptions: {
      input: ['index.html', 'sticker.html', 'studio.html', 'requests.html'],
    },
  },
})
