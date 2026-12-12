import { defineConfig, devices } from '@playwright/test';

// Runs against an application already started and seeded (see e2e/README.md).
// One worker: the tests share one database and some change it.
export default defineConfig({
  testDir: '.', outputDir: '../test-results', workers: 1, fullyParallel: false, retries: 0, timeout: 60_000,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3302', locale: 'fr-FR', trace: 'retain-on-failure', ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
  projects: [
    { name: 'sign-in', testMatch: 'auth.setup.ts' },
    { name: 'chromium', testMatch: '*.spec.ts', dependencies: ['sign-in'] },
  ],
});
