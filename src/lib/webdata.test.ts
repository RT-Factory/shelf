import { expect, test } from 'vitest';
import { isWebAllowed } from './webdata';

test('only https, exact listed hosts, no ports or passwords', () => {
  const ok = (u: string) => isWebAllowed(new URL(u));
  expect(ok('https://api.open-meteo.com/v1/forecast?x=1')).toBe(true);
  expect(ok('http://api.open-meteo.com/v1/forecast')).toBe(false);
  expect(ok('https://evil.api.open-meteo.com/')).toBe(false);
  expect(ok('https://api.open-meteo.com.evil.example/')).toBe(false);
  expect(ok('https://api.open-meteo.com:8443/')).toBe(false);
  expect(ok('https://user:pw@api.open-meteo.com/')).toBe(false);
  expect(ok('https://evil.example/')).toBe(false);
});
