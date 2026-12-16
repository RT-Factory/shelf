// Kept forever. Guards AGENTS.md rule 1: user code must not reach the main site.
import { test, expect } from '@playwright/test';

test('main site loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Small tools people made with AI');
});

test('sandbox says hello', async ({ request }) => {
  const res = await request.get(process.env.SANDBOX_URL + '/');
  expect(await res.text()).toContain('Hello');
  expect(res.headers()['content-security-policy']).toContain("form-action 'none'");
  expect(res.headers()['set-cookie']).toBeUndefined();
  expect(res.headers()['content-security-policy']).toContain("connect-src 'none'");
});

test('sandboxed frame cannot read parent.document', async ({ page }) => {
  await page.goto('/sandbox-test');
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-forms');
  // The frame's script tried parent.document and wrote what happened.
  await expect(page.frameLocator('iframe').locator('#out')).toHaveText('blocked');
});

test('other sites may not frame the main site', async ({ request }) => {
  for (const path of ['/', '/a/does-not-exist', '/signin']) {
    const h = (await request.get(path)).headers();
    expect(h['content-security-policy']).toBe("frame-ancestors 'none'");
    expect(h['x-frame-options']).toBe('DENY');
  }
});
