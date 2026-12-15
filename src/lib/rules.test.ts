import { expect, test } from 'vitest';
import { detectFormat, formatNumber, validateArtefact, RULES } from './rules';

const ok = { title: 'Tip split', description: 'Splits a bill fairly.', kind: 'tool', madeWith: 'claude', format: 'html', content: '<p>hi</p>', visibility: 'public' };

test('detectFormat', () => {
  expect(detectFormat('<!DOCTYPE html><p>')).toBe('html');
  expect(detectFormat('  <html>')).toBe('html');
  expect(detectFormat('# Notes')).toBe('markdown');
  expect(detectFormat('# Notes', 'a.HTM')).toBe('html');
  expect(detectFormat('<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>')).toBe('svg');
  expect(detectFormat('<svg>', 'x.md')).toBe('markdown');
  expect(detectFormat('%% note\nflowchart LR\n A-->B')).toBe('mermaid');
  expect(detectFormat('graphs are fun')).toBe('markdown');
  expect(detectFormat('timeline of my trip')).toBe('markdown');
  expect(detectFormat('pie title Pets\n "Dogs" : 3')).toBe('mermaid');
  expect(detectFormat('gantt\n title A')).toBe('mermaid');
  expect(detectFormat('Intro\n\ngantt\n')).toBe('markdown');
  expect(detectFormat("import { useState } from 'react';\nexport default function App() { return <p/>; }")).toBe('react');
  expect(detectFormat('Use `export default` and import from "react".')).toBe('markdown');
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
