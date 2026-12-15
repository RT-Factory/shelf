import { expect, test } from 'vitest';
import { inject, runtime, runtimeTag } from './runtime';

test('runtime is valid JavaScript', () => {
  expect(() => new Function(runtime('https://site.example'))).not.toThrow();
});

test('inject keeps the doctype first', () => {
  const tag = runtimeTag('https://s');
  expect(inject('<!DOCTYPE html><p>', tag).startsWith('<!DOCTYPE html><script>')).toBe(true);
  expect(inject('<p>', tag).startsWith('<script>')).toBe(true);
});
