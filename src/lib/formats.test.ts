import { expect, test } from 'vitest';
import { escapeHtml, mermaidPage, reactPage, svgPage } from './formats';

test('titles are escaped in every wrapper', () => {
  for (const page of [svgPage('<svg/>', '<b>&"'), mermaidPage('graph TD', '<b>&"'), reactPage('export default () => null', '<b>&"')])
    expect(page).toContain('<title>&lt;b&gt;&amp;&quot;</title>');
});

test('SVG drops the XML declaration and keeps the picture', () => {
  const p = svgPage('<?xml version="1.0"?>\n<svg id="s"></svg>', 'T');
  expect(p).not.toContain('<?xml');
  expect(p).toContain('<svg id="s"></svg>');
});

test('Mermaid source is text, never markup', () => {
  const p = mermaidPage('graph TD\n A["</pre><script>alert(1)</script>"]', 'T');
  expect(p).not.toContain('<script>alert(1)');
  expect(p).toContain('&lt;/pre&gt;&lt;script&gt;');
});

test('React source cannot close its script tag', () => {
  const p = reactPage('export default () => "</script><script>alert(1)</script>";', 'T');
  expect(p).not.toContain('</script><script>alert(1)');
  // Only the three script tags the wrapper adds: Tailwind, Babel and the start-up code.
  expect(p.match(/<script/g)!.length).toBe(3);
});

test('escapeHtml', () => {
  expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});
