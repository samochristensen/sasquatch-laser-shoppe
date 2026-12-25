import { defineConfig, loadEnv } from 'vite'
import { createShop } from './server/app.js'

function mountShop(server) {
  const { SHOP_ADMIN_KEY } = loadEnv(server.config.mode, server.config.envDir, 'SHOP_')
  const shop = createShop({ adminKey: SHOP_ADMIN_KEY })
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
