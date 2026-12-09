import { test, expect } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Email sign-in link is only shown in dev');

test('email link signs in, then out', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
});

test('bad email shows a fix', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill('nope');
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByText('Type an email like you@example.com.')).toBeVisible();
});
