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

  await page.goto('/');
  const tile = page.locator(`iframe[data-artefact="${id}"]`);
  await expect(tile).toHaveAttribute('sandbox', 'allow-scripts allow-forms');
  await expect(tile).not.toHaveAttribute('allow', /.+/);
});
