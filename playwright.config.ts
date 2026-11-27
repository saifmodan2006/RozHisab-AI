import { defineConfig, devices } from '@playwright/test'

const external = process.env.ROZHISAB_TEST_URL
export default defineConfig({
  testDir: './tests/browser',
  use: {
    ...devices['Desktop Chrome'],
    ...(process.env.ROZHISAB_CHROME_CHANNEL ? { channel: process.env.ROZHISAB_CHROME_CHANNEL } : {}),
    baseURL: external ? external.replace(/\/?$/, '/') : 'http://localhost:4173/',
  },
  webServer: external ? undefined : {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 45_000,
  },
})
