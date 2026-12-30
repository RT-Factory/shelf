import { afterEach, expect, test, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ env: { TURNSTILE_SECRET: 's' } }));
const { checkTurnstile } = await import('./turnstile');
afterEach(() => vi.unstubAllGlobals());
const answer = (f: () => Promise<Response>) => vi.stubGlobal('fetch', f);

test('Turnstile says yes or no', async () => {
  answer(async () => Response.json({ success: true }));
  expect(await checkTurnstile('t', null)).toBe(true);
  answer(async () => Response.json({ success: false }));
  expect(await checkTurnstile('t', null)).toBe(false);
});

test('when Turnstile is down nobody gets through, and nothing crashes', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  answer(async () => new Response('<!DOCTYPE html>', { status: 502 }));
  expect(await checkTurnstile('t', null)).toBe(false);
  answer(async () => { throw new TypeError('network'); });
  expect(await checkTurnstile('t', null)).toBe(false);
});
