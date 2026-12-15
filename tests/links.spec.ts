import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

const CODE = `<!doctype html><title>Links</title>
<a id="ext" href="https://example.com/hello">Out</a>
<button id="win" onclick="window.open('https://example.com/win')">Win</button>
<a id="hash" href="#below">Below</a><p id="below" style="margin-top:2000px">here</p>`;

test('links to other sites ask first, then open in a new tab', async ({ page }) => {
  await signIn(page);
  const id = await publish(page, { title: 'Links', content: CODE });
  const f = page.frameLocator('iframe.frame');

  await f.locator('#ext').click();
  const dialog = page.getByRole('dialog', { name: 'You’re leaving Shelf' });
  await expect(dialog).toContainText('https://example.com/hello');
  await dialog.getByRole('button', { name: 'Stay here' }).click();
  await expect(dialog).toHaveCount(0);

  await f.locator('#win').click();
  await expect(dialog).toContainText('https://example.com/win');
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Open it' }).click();
  expect((await popup).url()).toContain('example.com/win');

  await f.locator('#hash').click(); // in-page links still work, no question
  await expect(dialog).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(`/a/${id}`);
});
