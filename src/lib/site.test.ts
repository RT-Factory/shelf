import { expect, test, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ env: {} }));
const { safeNext } = await import('./site');

test('safeNext keeps same-site paths and refuses everything else', () => {
  expect(safeNext('/a/abc?x=1#comments')).toBe('/a/abc?x=1#comments');
  expect(safeNext('/dashboard')).toBe('/dashboard');
  for (const bad of ['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', '\t//evil.com', 'https://evil.com', 'javascript:alert(1)', '', null, undefined])
    expect(safeNext(bad)).toBe('/');
});
