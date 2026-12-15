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

export interface PublishInput { title?: string; description?: string; content: string; kind?: string; ai?: string; visibility?: string }

/** Fills the Publish form and submits. Returns the artefact id, or null if the page stayed on /publish. */
export async function publish(page: Page, p: PublishInput) {
  await page.goto('/publish');
  await page.getByLabel('Code', { exact: true }).fill(p.content);
  await page.getByLabel('Title').fill(p.title ?? 'Test artefact');
  await page.getByLabel('What does it do?').fill(p.description ?? 'A small thing for the tests.');
  await page.getByLabel(p.ai ?? 'Claude', { exact: true }).check();
  await page.getByLabel('Kind', { exact: true }).selectOption(p.kind ?? 'tool');
  if (p.visibility) await page.getByRole('radio', { name: new RegExp(p.visibility) }).check();
  await page.getByLabel(/I made this/).check();
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: /Publish to Shelf|Save changes/ }).click();
  await page.waitForLoadState();
  const m = /\/a\/([\w-]+)$/.exec(new URL(page.url()).pathname);
  return m ? m[1] : null;
}
