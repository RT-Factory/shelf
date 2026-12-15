import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('make a copy: prefilled, credited, private originals refused', async ({ browser }) => {
  const maker = await (await browser.newContext()).newPage();
  await signIn(maker);
  const id = await publish(maker, { title: 'Tip split', content: '<!doctype html><p id="x">tips</p>' });
  const priv = await publish(maker, { title: 'Secret one', content: '# s', visibility: 'Only me' });

  const fan = await (await browser.newContext()).newPage();
  await signIn(fan);
  await fan.goto(`/a/${id}`);
  await fan.getByRole('link', { name: 'Make a copy' }).click();
  await expect(fan.getByLabel('Title')).toHaveValue('Copy of Tip split');
  await expect(fan.getByLabel('Code', { exact: true })).toHaveValue('<!doctype html><p id="x">tips</p>');
  await fan.getByLabel(/I changed this copy myself/).check();
  await expect(fan.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await fan.getByRole('button', { name: 'Publish to Shelf' }).click();
  await expect(fan.getByText('Based on Tip split')).toBeVisible();
  await expect(fan.getByRole('link', { name: 'Tip split', exact: true })).toHaveAttribute('href', `/a/${id}`);

  await fan.goto(`/publish?copy=${priv}`);
  await expect(fan.getByRole('heading', { name: 'We can’t find that page' })).toBeVisible();
});
