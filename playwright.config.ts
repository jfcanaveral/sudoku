import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:4173';

// Tests the production build, so the content security policy is tested too.
// Uses the installed Chrome; no browser is downloaded.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: { baseURL, channel: 'chrome' },
  webServer: {
    command: 'npm run build && npm run preview',
    url: baseURL,
    reuseExistingServer: false,
  },
});
