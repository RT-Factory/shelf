import { test, expect, type Page } from '@playwright/test';
import { BASE, publish, signIn, newUser } from './helpers';
import pkg from '../package.json' with { type: 'json' };

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('settings: name, delete account', async ({ browser }) => {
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

  const id = await publish(me, { title: 'Mine for now', content: '# x' });
  const fan = await (await browser.newContext()).newPage();
  await signIn(fan);
  await fan.goto(`/a/${id}`);
  await fan.getByRole('button', { name: /^Add to dashboard/ }).click();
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

const themeMenu = (page: Page) => page.getByRole('banner').locator('[data-theme-menu]');
const themeIcon = (page: Page) => themeMenu(page).locator('summary');
const themeItem = (page: Page, name: string) => themeMenu(page).getByRole('button', { name, exact: true });

test('header: a signed-out visitor picks a theme, it changes at once and keeps what they typed; the version shows', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill('half-typed');
  await themeIcon(page).click();
  await themeItem(page, 'Midnight').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight');
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  await expect(page.getByLabel('Email')).toHaveValue('half-typed');
  await expect(themeMenu(page)).not.toHaveAttribute('open', '');
  await page.goto('/rules');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight');
  await themeIcon(page).click();
  await expect(themeItem(page, 'Midnight')).toHaveAttribute('aria-pressed', 'true');
  await expect(themeItem(page, 'Light')).toHaveAttribute('aria-pressed', 'false');
  await themeItem(page, 'Same as my device').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  await expect(page.getByRole('contentinfo')).toContainText(`Version ${pkg.version}`);
});

test('theme menu stays on screen on phones when signed in', async ({ browser }) => {
  const page = await newUser(browser);
  for (const width of [360, 390, 600]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/dashboard');
    await themeIcon(page).click();
    const box = (await page.locator('[data-theme-menu] .menu').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    if (width === 360) await page.screenshot({ path: 'test-results/menu-360.png' });
  }
});

test('theme menu: keyboard, Escape, click outside, and it stays on screen at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('/rules');
  await themeIcon(page).focus();
  await page.keyboard.press('Enter');
  await expect(themeItem(page, 'Sepia')).toBeVisible();
  const box = (await page.locator('[data-theme-menu] .menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await expect(themeItem(page, 'Same as my device').locator('.dot')).toHaveAttribute('aria-hidden', 'true');
  await page.keyboard.press('Escape');
  await expect(themeMenu(page)).not.toHaveAttribute('open', '');
  await expect(themeIcon(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); // second item: Light
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await themeIcon(page).click();
  await page.mouse.click(5, 600);
  await expect(themeMenu(page)).not.toHaveAttribute('open', '');
});

test('theme menu works without JavaScript', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
  const page = await ctx.newPage();
  await page.goto('/rules');
  await themeIcon(page).click();
  await themeItem(page, 'Ocean').click();
  await expect(page).toHaveURL(/\/rules$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean');
  await ctx.close();
});

test('POST /theme: unknown themes are ignored and next stays on Shelf', async ({ request }) => {
  const res = await request.post('/theme', { form: { theme: 'nope', next: '//evil.example' }, headers: { Origin: BASE }, maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toBe('/');
  expect(res.headers()['set-cookie'] ?? '').not.toContain('nope');
});
