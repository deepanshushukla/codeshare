import { defineConfig } from '@playwright/test';

// Real-browser tests for the code sandbox (see e2e/sandbox.spec.ts and
// src/test/snippetCorpus.ts). Locally this drives your installed Chrome, so no
// browser download is needed; CI installs Playwright's Chromium instead.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
  },
});
