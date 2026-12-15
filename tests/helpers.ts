import { expect, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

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

// ---- Shared by the feature tests (dev only: local D1 and the dev sign-in link). ----

export const BASE = 'http://localhost:4321';

/** Runs SQL on the local D1 and returns the rows. */
export function sql<T = Record<string, unknown>>(command: string): T[] {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'shelf-db', '--local', '--json', '--command', command], { stdio: 'pipe' }).toString();
  return (JSON.parse(out) as { results: T[] }[])[0]?.results ?? [];
}

export async function newUser(browser: Browser, email?: string) {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email);
  return page;
}

/** Signs in a fresh admin (role is read at sign-in, so sign in twice). */
export async function newAdmin(browser: Browser) {
  const email = `admin${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  await (await newUser(browser, email)).context().close();
  sql(`UPDATE users SET role = 'admin' WHERE email = '${email}'`);
  return newUser(browser, email);
}

/** JSON post from the page's own cookies, like the bridge does. */
export const postJson = (page: Page, path: string, data: unknown) => page.request.post(BASE + path, { data, headers: { Origin: BASE } });

/** Opens the editor, applies changes, saves. */
export async function edit(page: Page, id: string, p: { content?: string; visibility?: string; files?: string[] }) {
  await page.goto(`/publish?edit=${id}`);
  if (p.content !== undefined) await page.getByLabel('Code', { exact: true }).fill(p.content);
  if (p.files) {
    await page.getByRole('tab', { name: 'Upload a file' }).click();
    await page.locator('#file').setInputFiles(p.files);
  }
  if (p.visibility) await page.getByRole('radio', { name: new RegExp(p.visibility) }).check();
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(new RegExp(`/a/${id}$`));
}

/** Publishes by uploading files instead of pasting. Returns the id, or null if it stayed on /publish. */
export async function publishFiles(page: Page, files: string[], title = 'Uploaded') {
  await page.goto('/publish');
  await page.getByRole('tab', { name: 'Upload a file' }).click();
  await page.locator('#file').setInputFiles(files);
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('What does it do?').fill('Uploaded for the tests.');
  await page.getByLabel(/I made this|I changed this/).check();
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Publish to Shelf' }).click();
  await page.waitForLoadState();
  const m = /\/a\/([\w-]+)$/.exec(new URL(page.url()).pathname);
  return m ? m[1] : null;
}

/** The artefact's frame address on the sandbox (ends with a slash). */
export const frameSrc = async (page: Page, id: string) => {
  await page.goto(`/a/${id}`);
  return (await page.locator('iframe.frame').getAttribute('src'))!;
};
