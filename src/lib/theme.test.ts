import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { THEMES, type Theme } from './theme';

const css = readFileSync('src/styles/tokens.css', 'utf8').replace(/\/\*[^]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel, body }));
// The last rule that names the theme wins; light is the plain :root rule.
const value = (theme: Theme, prop: string) => {
  const hit = rules.filter((r) => (theme === 'light' ? r.sel.trim() === ':root' : r.sel.includes(`[data-theme="${theme}"]`)) && new RegExp(`${prop}:\\s*#`).test(r.body)).at(-1)!;
  return hit.body.match(new RegExp(`${prop}:\\s*(#[0-9a-fA-F]{6})`))![1].toUpperCase();
};

test('theme circle colours match --wall and --room in tokens.css', () => {
  for (const [k, t] of Object.entries(THEMES)) {
    expect([k, t.swatch.map((c) => c.toUpperCase())]).toEqual([k, [value(k as Theme, '--wall'), value(k as Theme, '--room')]]);
  }
});
