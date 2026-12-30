import { defineConfig, devices } from '@playwright/test';

const path = (process.env.PAGES_BASE_PATH || '').replace(/^\/+|\/+$/g, '');
const localURL = `http://127.0.0.1:8787/${path ? path + '/' : ''}`;
const baseURL = process.env.WEBSITE_URL ? process.env.WEBSITE_URL.replace(/\/?$/, '/') : localURL;

export default defineConfig({
  testDir: './tests',
  testMatch: ['e2e/**/*.spec.ts', 'garden/**/*.spec.ts'],
  timeout: 30_000,
  // The machines of GitHub are not equally fast, and the game takes all there is of one.
  expect: { timeout: process.env.CI ? 30_000 : 10_000 },
  fullyParallel: false,
  workers: 1,
  // One that fails is tried once more on GitHub, and named as flaky if it passes then: a slow runner alone does not hold the site back.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure', reducedMotion: 'reduce',
    // A preinstalled browser outside Playwright's own cache, when one is named.
    // Its microphone and camera are the browser's own test pictures and tones.
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {}) },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: process.env.WEBSITE_URL ? undefined : {
    command: 'npm run preview', url: localURL,
    reuseExistingServer: !process.env.CI, timeout: 30_000,
  },
});
