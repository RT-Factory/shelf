import { test, expect } from '@playwright/test';
import { edit, newUser, publish, signIn } from './helpers';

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

test('copies: unlisted can be copied; "Based on" goes when the original goes; signed out sees no copy button', async ({ browser }) => {
  const maker = await newUser(browser);
  const orig = (await publish(maker, { title: 'Unlisted orig', content: '# u', visibility: 'Only people with the link' }))!;
  const fan = await newUser(browser);
  await fan.goto(`/publish?copy=${orig}`);
  await expect(fan.getByLabel('Title')).toHaveValue('Copy of Unlisted orig');
  await expect(fan.getByRole('radio', { name: /Public/ })).toBeChecked(); // a copy starts public
  await fan.getByLabel(/I changed this copy myself/).check();
  await expect(fan.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await fan.getByRole('button', { name: 'Publish to Shelf' }).click();
  const copy = new URL(fan.url()).pathname.split('/')[2];
  await expect(fan.getByText('Based on Unlisted orig')).toBeVisible();

  await edit(maker, orig, { visibility: 'Only me' });
  await fan.goto(`/a/${copy}`);
  await expect(fan.getByText(/Based on/)).toHaveCount(0); // private originals are not linked

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/a/${copy}`);
  await expect(guest.getByRole('link', { name: 'Make a copy' })).toHaveCount(0);
  await guest.goto(`/publish?copy=${copy}`);
  await expect(guest).toHaveURL(/\/signin/);
});

test('a copy counts toward the daily publish limit', async ({ browser }) => {
  const maker = await newUser(browser);
  const orig = (await publish(maker, { title: 'Limit orig', content: '# l' }))!;
  const fan = await newUser(browser);
  for (let i = 0; i < 5; i++) await publish(fan, { title: `Fan ${i}`, content: '# f' });
  await fan.goto(`/publish?copy=${orig}`);
  await expect(fan.getByText('That’s the daily limit.')).toBeVisible();
  await expect(fan.getByRole('button', { name: 'Publish to Shelf' })).toBeDisabled();
});
