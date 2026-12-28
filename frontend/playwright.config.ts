import { defineConfig, devices } from '@playwright/test'

const backendPython =
  process.env.E2E_BACKEND_PYTHON ||
  (process.platform === 'win32'
    ? '..\\backend\\.venv\\Scripts\\python.exe'
    : '../backend/.venv/bin/python')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:15173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `${backendPython} -m tests.e2e_server`,
      cwd: '../backend',
      url: 'http://127.0.0.1:18000/health/ready',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        E2E_HOST: '127.0.0.1',
        E2E_PORT: '18000',
        E2E_FRONTEND_ORIGIN: 'http://localhost:15173',
        E2E_WEBHOOK_SECRET: 'e2e-webhook-secret-v2',
      },
    },
    {
      command: 'npm run dev -- --host localhost --port 15173 --strictPort',
      cwd: '.',
      url: 'http://localhost:15173',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        VITE_API_BASE_URL: 'http://localhost:18000/api/v1',
        VITE_MERCADOPAGO_PUBLIC_KEY: 'TEST-e2e-public-key',
      },
    },
  ],
})
