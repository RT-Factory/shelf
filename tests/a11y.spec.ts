// Accessibility: axe (WCAG 2.2 AA rules) on every page, light and dark. Kept as a regression guard.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { BASE, publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

/** Device light and dark, or the given picked themes. */
async function check(page: Page, path: string, picked?: string[]) {
  for (const scheme of picked ?? ['light', 'dark']) {
    if (picked) await page.context().addCookies([{ name: 'theme', value: scheme, url: BASE }]);
    else await page.emulateMedia({ colorScheme: scheme as 'light' | 'dark' });
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .exclude('iframe[sandbox]') // artefacts bring their own colours; they are the makers' work
      .exclude('astro-dev-toolbar')
      .analyze();
    const summary = violations.map((v) => `${scheme} ${path}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
    expect(summary).toEqual([]);
  }
}

test('signed-out pages', async ({ page }) => {
  for (const p of ['/', '/signin', '/rules', '/privacy', '/safety', '/from-claude', '/rooms', '/no-such-page']) await check(page, p);
});

test('signed-in pages', async ({ page }) => {
  await signIn(page);
  const id = await publish(page, { title: 'A11y check', content: '# hi' });
  await page.getByLabel('Add a comment').fill('A comment.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  for (const p of ['/', `/a/${id}`, `/a/${id}/code`, `/a/${id}/full`, '/publish', '/dashboard', '/settings', `/report?type=artefact&id=${id}`])
    await check(page, p);
});

test('theme menu open', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await page.locator('[data-theme-menu] summary').click();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('astro-dev-toolbar').analyze();
    expect(violations.map((v) => `${scheme}: ${v.id}`)).toEqual([]);
  }
});

test('extra themes', async ({ page }) => {
  test.setTimeout(120_000);
  const themes = ['sepia', 'ocean', 'midnight', 'contrast'];
  for (const p of ['/', '/rules']) await check(page, p, themes);
  await signIn(page);
  const id = await publish(page, { title: 'Themes check', content: '# hi' });
  for (const p of [`/a/${id}`, `/a/${id}/full`, '/publish', '/dashboard', '/settings', `/report?type=artefact&id=${id}`])
    await check(page, p, themes);
});

test('profile, saved and removed tiles, admin', async ({ browser }) => {
  const maker = await (await browser.newContext()).newPage();
  await signIn(maker);
  const keep = await publish(maker, { title: 'Kept', content: '# a' });
  const gone = await publish(maker, { title: 'Gone soon', content: '# b' });

  const email = `a11yadmin${Date.now()}@example.com`;
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email);
  for (const id of [keep, gone]) {
    await page.goto(`/a/${id}`);
    await page.getByRole('button', { name: /^Add to dashboard/ }).click();
  }
  await page.goto(`/report?type=artefact&id=${keep}`);
  await page.getByLabel('Spam or ads').check();
  await page.getByRole('button', { name: 'Send report' }).click();

  await maker.goto(`/a/${gone}`);
  await maker.getByRole('button', { name: 'Delete' }).click();
  await maker.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

  const ownerId = new URL(await maker.getByRole('link', { name: /your profile/ }).evaluate((a) => (a as HTMLAnchorElement).href)).pathname;
  await check(page, ownerId);
  await check(page, '/dashboard');

  execFileSync('npx', ['wrangler', 'd1', 'execute', 'shelf-db', '--local', '--command', `UPDATE users SET role = 'admin' WHERE email = '${email}'`], { stdio: 'pipe' });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, email);
  await check(page, '/admin/reports');
});
