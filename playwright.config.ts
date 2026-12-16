import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e', timeout: 150_000, retries: 0, reporter: 'list',
  use: { baseURL: 'http://localhost:4173', headless: true },
  webServer: { command: 'node scripts/serve-pages.mjs', url: 'http://localhost:4173/Project-Tracker-/', reuseExistingServer: true },
})
