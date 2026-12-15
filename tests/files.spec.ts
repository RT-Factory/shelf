import { test, expect } from '@playwright/test';
import path from 'node:path';
import { signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

const dir = path.join(import.meta.dirname, 'fixtures/site');
const files = ['index.html', 'style.css', 'app.js', 'dot.svg', 'about.html'].map((f) => path.join(dir, f));

test('several files: an HTML page with its styles, script, picture and a second page', async ({ page, request }) => {
  await signIn(page);
  await page.goto('/publish');
  await page.getByRole('tab', { name: 'Upload a file' }).click();
  await page.locator('#file').setInputFiles(files);
  await expect(page.getByText('Main page: index.html. Also sending 4 other files')).toBeVisible();
  await page.getByLabel('Title').fill('Several files');
  await page.getByLabel('What does it do?').fill('A page made of several files.');
  await page.getByLabel(/I made this/).check();
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Publish to Shelf' }).click();

  const f = page.frameLocator('iframe.frame');
  await expect(f.locator('#t')).toHaveCSS('color', 'rgb(1, 2, 3)');
  await expect(f.locator('#t')).toHaveAttribute('data-js', 'ran');
  await expect.poll(() => f.locator('#dot').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(10);
  await f.locator('#more').click(); // a link to its own page stays in the frame, no question
  await expect(f.locator('#about')).toHaveText('About page');

  const id = new URL(page.url()).pathname.split('/')[2];
  await page.goto(`/a/${id}/code`);
  await expect(page.getByRole('heading', { name: 'Other files' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'style.css' })).toBeVisible();

  // Opening a file as a top page is refused, like the page itself (§5).
  const src = (await page.goto(`/a/${id}`), await page.locator('iframe.frame').getAttribute('src'))!;
  const top = await request.get(src + 'style.css', { headers: { 'Sec-Fetch-Dest': 'document' } });
  expect(top.status()).toBe(403);
});

test('several files without a main page are refused', async ({ page }) => {
  await signIn(page);
  await page.goto('/publish');
  await page.evaluate(() => document.querySelector('[data-tabs]')?.remove()); // no-JS style: both panels
  await page.locator('#file').setInputFiles([path.join(dir, 'style.css'), path.join(dir, 'app.js')]);
  await page.getByLabel('Title').fill('No page');
  await page.getByLabel('What does it do?').fill('Has no main page at all.');
  await page.getByLabel(/I made this/).check();
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Publish to Shelf' }).click();
  await expect(page.getByText('With several files, one must be index.html')).toBeVisible();
});
