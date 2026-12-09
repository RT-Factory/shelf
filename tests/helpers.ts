import { expect, type Page } from '@playwright/test';

/** Signs in through the email-link form. Dev shows the link on the page; production never does. */
export async function signIn(page: Page, email = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`) {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await page.getByRole('link', { name: 'open the sign-in link' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  return email;
}
