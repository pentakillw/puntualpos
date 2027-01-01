import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4179';
const isExternalTarget = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /qa1000/,
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
        launchOptions: {
          args: ['--disable-quic'],
        },
      },
    },
    {
      name: 'qa-setup',
      testMatch: /qa1000[\\/]auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
        launchOptions: {
          args: ['--disable-quic'],
        },
      },
    },
    {
      name: 'qa-1000',
      dependencies: ['qa-setup'],
      testMatch: /qa1000[\\/]qa-1000\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
        storageState: '.auth/primary-session.json',
        launchOptions: {
          args: ['--disable-quic'],
        },
      },
    },
  ],
  webServer: isExternalTarget
    ? undefined
    : {
        command: 'node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4179 --strictPort',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        stdout: 'ignore',
        stderr: 'ignore',
        timeout: 60_000,
        env: {
          ...process.env,
          VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || 'https://mock-project.supabase.co',
          VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_test_key',
        },
      },
});
