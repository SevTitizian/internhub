import { defineConfig, devices } from '@playwright/test'

// The app as it ships: FastAPI serving the production frontend build, on a fresh database.
// Locally that's a throwaway SQLite file; CI sets DATABASE_URL to its Postgres service.
const port = 8123
const bin = process.env.CI ? '' : '.venv/bin/'
const database = process.env.DATABASE_URL ?? 'sqlite:///./e2e.db'

export default defineConfig({
  testDir: './tests',
  fullyParallel: false, // the tests share one server and database
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: {
    cwd: '../backend',
    command: [
      `${bin}alembic upgrade head`,
      `PYTHONPATH=. ${bin}python ../e2e/seed.py`,
      `${bin}uvicorn app.main:app --port ${port}`,
    ].join(' && '),
    env: { DATABASE_URL: database, ENVIRONMENT: 'development', STATIC_DIR: '../frontend/dist' },
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
