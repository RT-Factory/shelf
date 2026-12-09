import { expect, test } from 'vitest';
import { markdownToHtml } from './markdown';

test('markdown keeps formatting and drops scripts', () => {
  const html = markdownToHtml(
    '# Hi\n\n**bold** [ok](https://a.example) [bad](javascript:alert(1))\n\n<script>alert(1)</script><img src=x onerror=alert(1)><iframe src="https://x"></iframe>\n\n- [x] done',
    'T<itle>',
  );
  expect(html).toContain('<h1>Hi</h1>');
  expect(html).toContain('<strong>bold</strong>');
  expect(html).toContain('href="https://a.example"');
  expect(html).toContain('<title>T&lt;itle&gt;</title>');
  expect(html).not.toMatch(/<script>alert|onerror|javascript:|<iframe/i);
  expect(html).toContain('type="checkbox"');
});
