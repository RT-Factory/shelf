import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// A guestbook: everyone who opens it sees the same list.
const CODE = `<!doctype html><title>Guestbook</title><p id="out">…</p><button id="sign">Sign</button>
<script>
  const out = document.getElementById('out');
  const show = async () => { const r = await window.storage.get('names', true); out.textContent = 'names:' + (r ? r.value : ''); };
  document.getElementById('sign').onclick = async () => {
    const r = await window.storage.get('names', true);
    try { await window.storage.set('names', (r ? r.value + ',' : '') + 'x', true); await show(); }
    catch (e) { out.textContent = 'error:' + e.message; }
  };
  show();
</script>`;

test('shared data: everyone sees it, only signed-in people can save', async ({ browser }) => {
  const maker = await (await browser.newContext()).newPage();
  await signIn(maker);
  const id = await publish(maker, { title: 'Guestbook', content: CODE });
  const f = maker.frameLocator('iframe.frame');
  await expect(f.locator('#out')).toHaveText('names:');
  await f.locator('#sign').click();
  await expect(f.locator('#out')).toHaveText('names:x');

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/a/${id}`);
  await expect(guest.getByText('It shares what you save in it with everyone')).toBeVisible();
  const g = guest.frameLocator('iframe.frame');
  await expect(g.locator('#out')).toHaveText('names:x');
  await g.locator('#sign').click();
  await expect(g.locator('#out')).toHaveText('error:Sign in to save shared data.');

  // The server checks too, not just the page.
  const res = await guest.request.post(`/api/a/${id}/shared`, { data: { op: 'set', key: 'names', value: 'hacked' } });
  expect(res.status()).toBe(401);
});
