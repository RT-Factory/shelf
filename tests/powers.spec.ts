import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// The artefact page frame can save files and use full screen. Tiles get no extra powers.
// Camera, microphone and location are allowed too, but headless Chromium can't fake them
// inside an opaque-origin frame, so they are checked by hand.
const CODE = `<!doctype html><title>Powers</title>
<a id="dl" download="hi.txt" href="data:text/plain,hello">Save</a>
<p id="fs"></p>
<script>document.getElementById('fs').textContent = 'fullscreen:' + document.fullscreenEnabled;</script>`;

test('artefact frame: download and full screen; tiles locked', async ({ page }) => {
  await signIn(page);
  const id = await publish(page, { title: 'Powers', content: CODE });
  await page.goto(`/a/${id}`);
  const frame = page.locator('iframe.frame');
  await expect(frame).toHaveAttribute('allow', /camera/);
  const f = page.frameLocator('iframe.frame');
  await expect(f.locator('#fs')).toHaveText('fullscreen:true');
  const download = page.waitForEvent('download');
  await f.locator('#dl').click();
  expect((await download).suggestedFilename()).toBe('hi.txt');

  // Full screen fills the whole screen with the locked frame, on the artefact page and the full page.
  await page.getByRole('link', { name: 'Full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.matches('iframe.frame') ?? false)).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect(page).toHaveURL(`/a/${id}`);
  await page.goto(`/a/${id}/full`);
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.matches('iframe.full') ?? false)).toBe(true);

  await page.goto('/');
  const tile = page.locator(`iframe[data-artefact="${id}"]`);
  await expect(tile).toHaveAttribute('sandbox', 'allow-scripts allow-forms');
  await expect(tile).not.toHaveAttribute('allow', /.+/);
});

test('artefact frame can copy to the clipboard', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await signIn(page);
  await publish(page, { title: 'Copier', content: `<!doctype html><button id="c">Copy</button><p id="o">…</p>
<script>document.getElementById('c').onclick = () => navigator.clipboard.writeText('from the artefact').then(() => (document.getElementById('o').textContent = 'copied'), (e) => (document.getElementById('o').textContent = 'error:' + e.message));</script>` });
  const f = page.frameLocator('iframe.frame');
  await f.locator('#c').click();
  await expect(f.locator('#o')).toHaveText('copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('from the artefact');
});
