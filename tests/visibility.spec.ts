import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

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
