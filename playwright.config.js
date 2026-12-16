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
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4174 --strictPort',
    url: baseURL,
  },
})
