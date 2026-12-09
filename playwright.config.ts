import { defineConfig } from '@playwright/test';

// Set SITE_URL and SANDBOX_URL to test the deployed Workers (npm run test:live). Otherwise local.
const live = !!process.env.SITE_URL;
process.env.SANDBOX_URL ??= 'http://localhost:8788';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: process.env.SITE_URL ?? 'http://localhost:4321' },
  webServer: live
    ? undefined
    : [
        // --ignore-lock: astro dev auto-backgrounds under coding agents; Playwright needs it in the foreground.
        { command: 'npx astro dev --ignore-lock', url: 'http://localhost:4321', reuseExistingServer: true },
        { command: 'npm run dev:sandbox', url: 'http://localhost:8788', reuseExistingServer: true },
      ],
});
