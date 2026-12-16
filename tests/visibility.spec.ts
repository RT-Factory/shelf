import { test, expect } from '@playwright/test';
import { BASE, edit, frameSrc, newUser, publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('unlisted opens by link only; private is the maker’s alone', async ({ browser }) => {
  const me = await (await browser.newContext()).newPage();
  await signIn(me);
  const unlisted = await publish(me, { title: 'Link only', content: '# u', visibility: 'Only people with the link' });
  await expect(me.getByText('Only people with the link can see this artefact.')).toBeVisible();
  const priv = await publish(me, { title: 'Just mine', content: '# p', visibility: 'Only me' });
  await expect(me.getByText('Only you can see this artefact.')).toBeVisible();
  await me.getByRole('link', { name: /your profile/ }).click();
  await expect(me.getByRole('link', { name: 'Just mine' }).first()).toBeVisible(); // the maker sees both on their profile

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await expect(other.getByRole('link', { name: 'Link only' })).toHaveCount(0);
  await expect(other.getByRole('link', { name: 'Just mine' })).toHaveCount(0);
  await other.goto(`/a/${unlisted}`);
  await expect(other.getByRole('heading', { name: 'Link only' })).toBeVisible();
  await expect(other.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  for (const p of [`/a/${priv}`, `/a/${priv}/code`, `/a/${priv}/full`]) {
    await other.goto(p);
    await expect(other.getByText('This artefact is gone')).toBeVisible();
  }
  const sitemap = await (await other.request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain(unlisted!);
  expect(sitemap).not.toContain(priv!);
});

test('made private after someone saved it: removed tile; save, vote and report are refused by the server', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = (await publish(maker, { title: 'Going private', content: '# g' }))!;
  const fan = await newUser(browser);
  const seen = await frameSrc(fan, id);
  await fan.getByRole('button', { name: /to your dashboard/ }).click();
  const asFrame = { headers: { 'Sec-Fetch-Dest': 'iframe' } };
  expect((await fan.request.get(seen, asFrame)).status()).toBe(200);
  expect((await fan.request.get(seen.replace(/\/[^/]+\/$/, '/1/'), asFrame)).status()).toBe(404); // unsigned link

  await edit(maker, id, { visibility: 'Only me' });
  // The link the fan saw stops working; the maker's new one works (sandbox/sign.ts).
  expect((await fan.request.get(seen, asFrame)).status()).toBe(404);
  expect((await maker.request.get(await frameSrc(maker, id), asFrame)).status()).toBe(200);
  await maker.goto('/dashboard');
  await expect(maker.getByRole('row').filter({ hasText: 'Going private' })).toContainText('Only me');

  await fan.goto('/dashboard');
  await expect(fan.getByText('Its maker made it private. It can’t be opened.')).toBeVisible();
  const post = (path: string, form: Record<string, string>) => fan.request.post(BASE + path, { form, headers: { Origin: BASE }, maxRedirects: 0 });
  expect((await post(`/a/${id}/save`, { saved: '1', next: '/' })).status()).toBe(400);
  expect((await post(`/a/${id}/vote`, { voted: '1', next: '/' })).status()).toBe(400);
  expect((await fan.request.get(`/report?type=artefact&id=${id}`)).status()).toBe(404);
  await fan.getByRole('button', { name: 'Remove Going private' }).click(); // removing still works
  await expect(fan.getByText('Your dashboard is empty')).toBeVisible();

  await edit(maker, id, { visibility: 'Public' }); // and back
  await fan.goto('/');
  await expect(fan.getByRole('link', { name: 'Going private', exact: true })).toBeVisible();
});

test('other people’s profiles never list unlisted ones', async ({ browser }) => {
  const maker = await newUser(browser);
  await publish(maker, { title: 'Profile public', content: '# a' });
  await publish(maker, { title: 'Profile unlisted', content: '# b', visibility: 'Only people with the link' });
  const profile = (await maker.getByRole('link', { name: /your profile/ }).getAttribute('href'))!;
  const other = await (await browser.newContext()).newPage();
  await other.goto(profile);
  await expect(other.getByRole('link', { name: 'Profile public', exact: true })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Profile unlisted', exact: true })).toHaveCount(0);
});
