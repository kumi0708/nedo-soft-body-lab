import { defineConfig } from '@playwright/test';

// 静的ビルドをサブパス（GitHub Pages 想定）で配信し、その上で E2E を実行する。
const BASE = '/nedo-soft-body-lab/';
const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1, // GPU を共有するため直列実行
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    viewport: { width: 1440, height: 900 },
    // WebGPU を使うため、既定はインストール済み Chrome。PW_CHANNEL= （空）で Playwright 同梱 Chromium を使う（CI）。
    channel: process.env.PW_CHANNEL === undefined ? 'chrome' : process.env.PW_CHANNEL || undefined,
    launchOptions: { args: ['--enable-unsafe-webgpu'] },
  },
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    env: { BASE_PATH: BASE },
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
