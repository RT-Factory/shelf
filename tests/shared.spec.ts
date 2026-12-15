import { test, expect } from '@playwright/test';
import { BASE, edit, newUser, postJson, publish, signIn, sql } from './helpers';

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

test('shared data: limits, JSON only, private and deleted artefacts', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = (await publish(maker, { title: 'Shared limits', content: '<!doctype html><p>x</p>' }))!;
  const api = (data: unknown, page = maker) => postJson(page, `/api/a/${id}/shared`, data);

  expect((await api({ op: 'set', key: 'a', value: '1' })).status()).toBe(200);
  expect(await (await api({ op: 'get', key: 'a' })).json()).toEqual({ key: 'a', value: '1', shared: true });
  expect((await api({ op: 'set', key: 'big', value: 'x'.repeat(64 * 1024 + 1) })).status()).toBe(413);
  expect((await api({ op: 'set', key: 'k'.repeat(201), value: '1' })).status()).toBe(400);
  expect((await api({ op: 'drop' })).status()).toBe(400);
  const text = await maker.request.post(`${BASE}/api/a/${id}/shared`, { data: '{"op":"get","key":"a"}', headers: { 'Content-Type': 'text/plain', Origin: BASE } });
  expect(text.status()).toBe(415);

  // 1 MB per artefact: 15 values of 64 KB fit, a 16th (plus the keys) does not.
  for (let i = 0; i < 15; i++) expect((await api({ op: 'set', key: `fill${i}`, value: 'x'.repeat(64 * 1024) })).status()).toBe(200);
  const full = await api({ op: 'set', key: 'one-more', value: 'x'.repeat(64 * 1024) });
  expect(full.status()).toBe(413);
  expect((await full.json()).error).toBe('This artefact’s shared data is full.');

  // Daily limit: pretend this user already saved 500 times today.
  const userId = sql<{ id: string }>(`SELECT owner_id AS id FROM artefacts WHERE id = '${id}'`)[0].id;
  sql(`UPDATE shared_writes SET n = 500 WHERE user_id = '${userId}'`);
  const limited = await api({ op: 'set', key: 'a', value: '2' });
  expect(limited.status()).toBe(429);
  expect((await limited.json()).error).toMatch(/500 times today/);

  const other = await newUser(browser);
  await edit(maker, id, { visibility: 'Only me' });
  expect((await api({ op: 'get', key: 'a' }, other)).status()).toBe(404);

  await maker.goto(`/a/${id}`);
  await maker.getByRole('button', { name: 'Delete' }).click();
  await maker.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(maker).toHaveURL(/dashboard/);
  expect(sql(`SELECT key FROM shared_data WHERE artefact_id = '${id}'`)).toEqual([]);
});

test('deleting an account keeps what it saved in shared data, without its name', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = (await publish(maker, { title: 'Kept data', content: '<!doctype html><p>x</p>' }))!;
  const writer = await newUser(browser);
  expect((await postJson(writer, `/api/a/${id}/shared`, { op: 'set', key: 'note', value: 'hello' })).status()).toBe(200);
  await writer.goto('/settings');
  await writer.getByRole('button', { name: 'Delete my account' }).click();
  await writer.getByLabel(/to confirm/).fill('delete');
  await writer.getByRole('button', { name: 'Delete my account' }).click();
  await expect(writer.getByText('Your account is deleted.')).toBeVisible();
  expect(sql(`SELECT value, updated_by FROM shared_data WHERE artefact_id = '${id}'`)).toEqual([{ value: 'hello', updated_by: null }]);
});
