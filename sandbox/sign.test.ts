import { expect, test } from 'vitest';
import { checkToken, frameToken } from './sign';

test('signed frame links: only the right secret, id and version pass', async () => {
  const t = await frameToken('s3cret', 'abcDEF123456', 1765000000000);
  expect(t).toMatch(/^1765000000000\.[A-Za-z0-9_-]{43}$/);
  expect(await checkToken('s3cret', 'abcDEF123456', t)).toBe('1765000000000');
  expect(await checkToken('other', 'abcDEF123456', t)).toBeNull(); // wrong secret
  expect(await checkToken('s3cret', 'abcDEF123457', t)).toBeNull(); // another artefact
  expect(await checkToken('s3cret', 'abcDEF123456', t.replace('1765000000000', '1765000000001'))).toBeNull(); // another version
  expect(await checkToken('s3cret', 'abcDEF123456', '1765000000000')).toBeNull(); // old unsigned link
  expect(await checkToken('', 'abcDEF123456', t)).toBeNull(); // not set up: refuse
});
