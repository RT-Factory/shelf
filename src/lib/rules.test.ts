import { expect, test } from 'vitest';
import { detectFormat, formatNumber, validateArtefact, RULES } from './rules';

const ok = { title: 'Tip split', description: 'Splits a bill fairly.', kind: 'tool', madeWith: 'claude', format: 'html', content: '<p>hi</p>' };

test('detectFormat', () => {
  expect(detectFormat('<!DOCTYPE html><p>')).toBe('html');
  expect(detectFormat('  <html>')).toBe('html');
  expect(detectFormat('# Notes')).toBe('markdown');
  expect(detectFormat('# Notes', 'a.HTM')).toBe('html');
});

test('formatNumber', () => {
  expect(formatNumber(1)).toBe('No. 0001');
  expect(formatNumber(12345)).toBe('No. 12345');
});

test('validateArtefact', () => {
  expect(validateArtefact(ok)).toEqual({});
  expect(Object.keys(validateArtefact({ ...ok, title: 'ab', kind: 'x', madeWith: 'y', content: ' ' }))).toEqual(['title', 'kind', 'madeWith', 'content']);
  expect(validateArtefact({ ...ok, content: 'a'.repeat(RULES.maxBytes) })).toEqual({});
  expect(validateArtefact({ ...ok, content: 'a'.repeat(RULES.maxBytes + 1) }).content).toMatch(/1 MB/);
});
