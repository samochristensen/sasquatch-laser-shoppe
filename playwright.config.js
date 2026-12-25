import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4174'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    channel: 'chrome',
    reducedMotion: 'reduce',
    viewport: { width: 1366, height: 870 },
  },
  webServer: {
    command: 'npm run build && npm start',
    env: {
      HOST: '127.0.0.1', PORT: '4174', PUBLIC_ORIGIN: '',
      SHOP_DB: ':memory:', SHOP_ADMIN_KEY: 'playwright-private-inbox-key',
      SHOP_FEEDBACK_EMAIL: 'feedback@example.org', SHOP_RESEND_API_KEY: '',
    },
    url: baseURL,
  },
})
