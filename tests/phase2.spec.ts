// Phase 2 checks from docs/implementation-plan.md. Dev only (dev sign-in link, local D1).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link and local D1');

const BASE = 'http://localhost:4321';
const sql = (command: string) =>
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'shelf-db', '--local', '--command', command], { stdio: 'pipe' });

/** Form post with the same Origin a browser would send (Astro blocks cross-site posts). */
const post = (page: Page, path: string, form: Record<string, string>) =>
  page.request.post(BASE + path, { form, headers: { Origin: BASE }, maxRedirects: 0 });

async function newUser(browser: Browser, email?: string) {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email);
  return page;
}

test('vote twice → count goes up once; press again removes it; no button on own work', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = await publish(maker, { title: 'Vote me', content: '# hi' });
  await expect(maker.getByRole('button', { name: /Vote for/ })).toHaveCount(0);

  const fan = await newUser(browser);
  await post(fan, `/a/${id}/vote`, { voted: '1', next: `/a/${id}` });
  await post(fan, `/a/${id}/vote`, { voted: '1', next: `/a/${id}` });
  await fan.goto(`/a/${id}`);
  const remove = fan.getByRole('button', { name: 'Remove your vote for Vote me, 1 vote' });
  await expect(remove).toBeVisible();
  await remove.click(); // JS swap, no reload
  await expect(fan.getByRole('button', { name: 'Vote for Vote me, 0 votes' })).toBeVisible();
});

test('comments: reply stays one level, Maker tag, delete own; 31st in 24 hours refused', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = await publish(maker, { title: 'Talk about me', content: '# hi' });
  await maker.getByLabel('Add a comment').fill('Thanks for trying it.');
  await maker.getByRole('button', { name: 'Post comment' }).click();
  await expect(maker.locator('.comment .maker')).toBeVisible();

  const fan = await newUser(browser);
  await fan.goto(`/a/${id}`);
  await fan.getByText('Reply').first().click();
  await fan.getByRole('textbox', { name: /Reply to/ }).fill('Nice <b>work</b> https://x.example');
  await fan.getByRole('button', { name: 'Post reply' }).click();
  await expect(fan.locator('.reply-item .text')).toHaveText('Nice <b>work</b> https://x.example'); // plain text, no link
  await expect(fan.locator('.reply-item a[href^="https://x"]')).toHaveCount(0);
  await expect(fan.getByRole('heading', { name: 'Comments 2' })).toBeVisible();

  await fan.locator('.reply-item summary', { hasText: 'Delete' }).click();
  await fan.locator('.reply-item').getByRole('button', { name: 'Delete' }).click();
  await expect(fan.getByRole('heading', { name: 'Comments 1' })).toBeVisible();

  // 30 more by request; the deleted reply no longer counts.
  for (let i = 0; i < 30; i++) await post(fan, `/a/${id}`, { body: `Comment ${i}` });
  await fan.goto(`/a/${id}`);
  await fan.getByLabel('Add a comment').fill('One too many');
  await fan.getByRole('button', { name: 'Post comment' }).click();
  await expect(fan.getByText(/You’ve written 30 comments today/)).toBeVisible();
});

test('5 reporters → hidden; admin Show again → back in Browse', async ({ browser }) => {
  test.setTimeout(120_000);
  const maker = await newUser(browser);
  const id = await publish(maker, { title: `Report target ${Date.now()}`, content: '# spam' });
  const title = await maker.getByRole('heading', { level: 1 }).textContent();

  for (let i = 0; i < 5; i++) {
    const r = await newUser(browser);
    await r.goto(`/a/${id}`);
    await r.getByRole('link', { name: 'Report this artefact' }).click();
    await r.getByLabel('Spam or ads').check();
    await r.getByRole('button', { name: 'Send report' }).click();
    await expect(r.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await r.context().close();
  }

  const anon = await (await browser.newContext()).newPage();
  await anon.goto('/');
  await expect(anon.getByRole('link', { name: title! })).toHaveCount(0);
  await anon.goto(`/a/${id}`);
  await expect(anon.getByRole('heading', { name: 'This artefact is gone' })).toBeVisible();
  const frame = await anon.request.get(`http://localhost:8788/${id}/1`, { headers: { 'Sec-Fetch-Dest': 'iframe' } });
  expect(frame.status()).toBe(404); // the sandbox refuses hidden files too

  // Make an admin: sign in once to create the user, set the role, sign in again for a fresh session.
  const email = `admin${Date.now()}@example.com`;
  const first = await newUser(browser, email);
  await first.context().close();
  sql(`UPDATE users SET role = 'admin' WHERE email = '${email}'`);
  const admin = await newUser(browser, email);

  await admin.goto('/admin/reports');
  const row = admin.getByRole('row').filter({ hasText: title! });
  await expect(row).toContainText('Spam or ads');
  await expect(row).toContainText('Hidden');
  await row.getByRole('button', { name: 'Hide' }).click();
  await admin.getByRole('link', { name: /^Done/ }).click();
  await admin.getByRole('row').filter({ hasText: title! }).getByRole('button', { name: 'Show again' }).click();

  await anon.goto('/');
  await expect(anon.getByRole('link', { name: title! }).first()).toBeVisible();
  expect((await anon.request.get(`http://localhost:8788/${id}/1`, { headers: { 'Sec-Fetch-Dest': 'iframe' } })).status()).toBe(200);
  const log = sql(`SELECT action FROM admin_log ORDER BY created_at DESC LIMIT 2`).toString();
  expect(log).toContain('show');
  expect(log).toContain('hide');
});
