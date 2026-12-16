import { defineConfig } from '@playwright/test'
// Runs against `npm run dev:demo` (http://localhost:3000). Not part of CI.
export default defineConfig({ testDir: 'tests/demo', timeout: 120_000, reporter: 'list', workers: 1, use: { baseURL: 'http://localhost:3000', headless: true, viewport: { width: 1500, height: 950 } } })
