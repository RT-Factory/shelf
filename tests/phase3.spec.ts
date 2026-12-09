import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('settings: name, theme, delete account', async ({ browser }) => {
  const me = await (await browser.newContext()).newPage();
  await signIn(me);
  await me.goto('/settings');
  await me.getByLabel('Display name').fill('X');
  await me.getByRole('button', { name: 'Save name' }).click();
  await expect(me.getByText('Use 2 to 40 characters.')).toBeVisible();
  await me.getByLabel('Display name').fill('Ana K.');
  await me.getByRole('button', { name: 'Save name' }).click();
  await expect(me.getByRole('status')).toHaveText('Saved.');
  await expect(me.getByRole('link', { name: 'AK, your profile' })).toBeVisible(); // header updated at once

  await me.getByLabel('Dark').check();
  await me.getByRole('button', { name: 'Save theme' }).click();
  await expect(me.locator('html')).toHaveAttribute('data-theme', 'dark');

  const id = await publish(me, { title: 'Mine for now', content: '# x' });
  const fan = await (await browser.newContext()).newPage();
  await signIn(fan);
  await fan.goto(`/a/${id}`);
  await fan.getByRole('button', { name: /to your dashboard/ }).click();
  const other = await publish(fan, { title: 'Fan work', content: '# y' });
  await me.goto(`/a/${other}`);
  await me.getByRole('button', { name: /Vote for Fan work/ }).click();
  await me.getByLabel('Add a comment').fill('Lovely.');
  await me.getByRole('button', { name: 'Post comment' }).click();

  await me.goto('/settings');
  await me.getByRole('button', { name: 'Delete my account' }).click();
  await expect(me.getByText('Type the word delete')).toBeVisible();
  await me.getByLabel(/to confirm/).fill('delete');
  await me.getByRole('button', { name: 'Delete my account' }).click();
  await expect(me.getByText('Your account is deleted.')).toBeVisible();
  await expect(me.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await fan.goto('/dashboard');
  await expect(fan.getByText('Its maker removed it. It can’t be opened.')).toBeVisible();
  await fan.goto(`/a/${other}`);
  await expect(fan.locator('.vote.static')).toHaveText(/0 votes/);
  await expect(fan.getByRole('heading', { name: 'Comments 0' })).toBeVisible();
});
