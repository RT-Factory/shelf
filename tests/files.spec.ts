import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { edit, frameSrc, newAdmin, newUser, publishFiles, signIn } from './helpers';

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

test('several files: edit keeps or replaces them; switching to Markdown drops them; delete removes them', async ({ page, request }) => {
  await signIn(page);
  const id = (await publishFiles(page, files, 'Edit files'))!;
  const css = async () => (await request.get((await frameSrc(page, id)) + 'style.css', { headers: { 'Sec-Fetch-Dest': 'style' } })).status();
  expect(await css()).toBe(200);

  await edit(page, id, { content: (await page.goto(`/a/${id}/code`), await page.getByLabel('Code').textContent())! + '\n' });
  expect(await css()).toBe(200); // no new files: kept
  await page.goto(`/publish?edit=${id}`);
  await expect(page.getByText('Keeps 4 other files')).toBeVisible();

  await edit(page, id, { files: [path.join(dir, 'index.html'), path.join(dir, 'app.js')] });
  expect(await css()).toBe(404); // new files replace the old set
  const js = (await request.get((await frameSrc(page, id)) + 'app.js', { headers: { 'Sec-Fetch-Dest': 'script' } })).status();
  expect(js).toBe(200);

  await page.goto(`/publish?edit=${id}`);
  await page.getByLabel('Code', { exact: true }).fill('# now markdown');
  await page.getByLabel('Found:').selectOption('markdown');
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.goto(`/a/${id}/code`);
  await expect(page.getByRole('heading', { name: 'Other files' })).toHaveCount(0);

  await edit(page, id, { files: [path.join(dir, 'index.html'), path.join(dir, 'style.css')] });
  const src = await frameSrc(page, id);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  expect((await request.get(src + 'style.css', { headers: { 'Sec-Fetch-Dest': 'style' } })).status()).toBe(404);
});

test('several files: bad names, too many and too big are refused', async ({ page }, info) => {
  await signIn(page);
  const tmp = info.outputPath('bad');
  fs.mkdirSync(tmp, { recursive: true });
  const write = (name: string, body: string | Buffer) => (fs.writeFileSync(path.join(tmp, name), body), path.join(tmp, name));
  const index = write('index.html', '<!doctype html><p>x</p>');

  expect(await publishFiles(page, [index, write('run.exe', 'x')], 'Bad type')).toBeNull();
  await expect(page.getByText('“run.exe”: Shelf can’t use this kind of file.')).toBeVisible();

  const many = Array.from({ length: 51 }, (_, i) => write(`f${i}.txt`, 'x'));
  expect(await publishFiles(page, [index, ...many], 'Too many')).toBeNull();
  await expect(page.getByText('Add up to 50 files.')).toBeVisible();

  const big = Array.from({ length: 6 }, (_, i) => write(`b${i}.png`, Buffer.alloc(1024 * 1024)));
  expect(await publishFiles(page, [index, ...big], 'Too big')).toBeNull();
  await expect(page.getByText('All files together can be up to 5 MB.')).toBeVisible();
});

test('admin hide: the page and its files are refused by the sandbox; Show again brings them back', async ({ browser, request }) => {
  const maker = await newUser(browser);
  const id = (await publishFiles(maker, files, 'Hide my files'))!;
  const src = await frameSrc(maker, id);
  const get = async (p: string) => (await request.get(src + p, { headers: { 'Sec-Fetch-Dest': 'iframe' } })).status();
  expect(await get('style.css')).toBe(200);

  const fan = await newUser(browser);
  await fan.goto(`/report?type=artefact&id=${id}`);
  await fan.getByLabel('Spam or ads').check();
  await fan.getByRole('button', { name: /report/i }).click();
  const admin = await newAdmin(browser);
  await admin.goto('/admin/reports');
  await admin.getByRole('row').filter({ hasText: 'Hide my files' }).getByRole('button', { name: 'Hide' }).click();
  expect(await get('')).toBe(404);
  expect(await get('style.css')).toBe(404);

  await admin.getByRole('link', { name: /^Done/ }).click();
  await admin.getByRole('row').filter({ hasText: 'Hide my files' }).getByRole('button', { name: 'Show again' }).click();
  expect(await get('style.css')).toBe(200);
});
