import { defineConfig, devices } from '@playwright/test';

// Browser tests for apps/web on the three engines. They assert on the text
// and on selection offsets, never on pixels; screenshots are saved separately
// for people to review.
//
//   npm run test:e2e                           Chromium, the engine of the Windows app
//   npm run test:e2e:all                       all three engines
//   npm run test:e2e:all -- --project=webkit   one other engine
//
// Until the app is complete on Windows only Chromium is run, by people and by
// CI (decision D-028). The other engines are run before release.

const PORT = 4173;
const isCI = !!process.env['CI'];

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  // More than a few browsers at once starve each other on an ordinary machine
  // and tests then time out while loading the page.
  workers: 4,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI
    ? [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]]
    : [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1100, height: 800 },
    locale: 'en-US',
    colorScheme: 'light',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 800 } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1100, height: 800 } },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1100, height: 800 } },
    },
  ],
  // The built site, as the desktop app will load it.
  webServer: {
    command: `npm run build -w @rasf/web && npm run preview -w @rasf/web -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
