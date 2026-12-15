import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('SVG and Mermaid become pages; code view shows the source', async ({ page }) => {
  await signIn(page);
  const svg = await publish(page, { title: 'A circle', content: '<svg viewBox="0 0 10 10"><circle id="c" cx="5" cy="5" r="4"/></svg>' });
  await expect(page.getByText('SVG picture')).toBeVisible();
  await expect(page.frameLocator('iframe.frame').locator('#c')).toBeAttached();
  await page.goto(`/a/${svg}/code`);
  await expect(page.getByLabel('Code')).toHaveText('<svg viewBox="0 0 10 10"><circle id="c" cx="5" cy="5" r="4"/></svg>');

  await publish(page, { title: 'A flow', content: 'flowchart LR\n  Start --> Done' });
  await expect(page.getByText('Mermaid diagram')).toBeVisible();
  // Mermaid loads from jsDelivr and draws an SVG.
  await expect(page.frameLocator('iframe.frame').locator('svg').first()).toBeVisible({ timeout: 15_000 });
});
