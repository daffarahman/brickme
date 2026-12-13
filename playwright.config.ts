import { defineConfig } from '@playwright/test'
export default defineConfig({
  workers: 1,
  timeout: 90000,
  testMatch: '**/*.spec.ts',
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5199 --strictPort',
    url: 'http://127.0.0.1:5199',
  },
  use: {
    baseURL: 'http://127.0.0.1:5199',
    viewport: { width: 1200, height: 820 },
    channel: process.env.TEST_CHANNEL || undefined,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
})
