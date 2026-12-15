import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// Counts visits two ways: the localStorage stand-in and Claude-style window.storage.
const CODE = `<!doctype html><title>Counter</title><p id="ls">…</p><p id="kv">…</p><p id="list">…</p>
<script>
  const n = Number(localStorage.getItem('visits') || 0) + 1;
  localStorage.setItem('visits', n);
  document.getElementById('ls').textContent = 'ls:' + n;
  (async () => {
    const got = await window.storage.get('visits');
    const k = Number(got ? got.value : 0) + 1;
    await window.storage.set('visits', String(k));
    document.getElementById('kv').textContent = 'kv:' + k;
    document.getElementById('list').textContent = 'keys:' + (await window.storage.list()).keys.join(',');
  })().catch((e) => (document.getElementById('kv').textContent = 'error:' + e.message));
</script>`;

test('artefacts remember things for this viewer, and only their own', async ({ page }) => {
  await signIn(page);
  const a = await publish(page, { title: 'Counter A', content: CODE });
  const f = page.frameLocator('iframe.frame');
  await expect(f.locator('#ls')).toHaveText('ls:1');
  await expect(f.locator('#kv')).toHaveText('kv:1');
  await page.reload();
  await expect(f.locator('#ls')).toHaveText('ls:2');
  await expect(f.locator('#kv')).toHaveText('kv:2');
  await expect(f.locator('#list')).toHaveText('keys:visits');
  await page.goto(`/a/${a}/full`);
  await expect(page.frameLocator('iframe.full').locator('#ls')).toHaveText('ls:3');

  await publish(page, { title: 'Counter B', content: CODE }); // same code, separate data
  await expect(f.locator('#ls')).toHaveText('ls:1');
  await expect(f.locator('#kv')).toHaveText('kv:1');
});
