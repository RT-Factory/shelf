import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:4321' },
  webServer: [
    // --ignore-lock: astro dev auto-backgrounds under coding agents; Playwright needs it in the foreground.
    { command: 'npx astro dev --ignore-lock', url: 'http://localhost:4321', reuseExistingServer: true },
    { command: 'npm run dev:sandbox', url: 'http://localhost:8788', reuseExistingServer: true },
  ],
});
