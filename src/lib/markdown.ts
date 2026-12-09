import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

// Business rules §5: Markdown becomes HTML on the server with all scripts removed.
const ALLOWED: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'blockquote', 'pre', 'code', 'kbd',
    'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'strong', 'b', 'em', 'i', 'del', 's', 'sub', 'sup', 'mark',
    'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'input',
  ],
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    th: ['align'], td: ['align'], ol: ['start'],
    input: ['type', 'checked', 'disabled'], // GitHub-style task lists
    code: ['class'],
  },
  allowedSchemes: ['https', 'mailto'],
  allowedSchemesByTag: { img: ['https', 'data'] },
  allowedClasses: { code: [/^language-[\w-]+$/] },
  exclusiveFilter: (f) => f.tag === 'input' && f.attribs.type !== 'checkbox',
};

/** Full HTML document for the sandbox. */
export function markdownToHtml(md: string, title: string): string {
  const body = sanitizeHtml(marked.parse(md, { async: false, gfm: true }), ALLOWED);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CSS = `body{margin:0;background:#fff;color:#161917;font:17px/1.6 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 24px 64px}
h1,h2,h3{line-height:1.2;letter-spacing:-.01em}a{color:#1D4A3B}
img{max-width:100%;height:auto}pre{background:#F3F5F2;padding:14px;border-radius:6px;overflow:auto}
code{font:14px ui-monospace,monospace}table{border-collapse:collapse}th,td{border:1px solid #D3D7D2;padding:6px 10px}
blockquote{margin:0;padding-left:16px;border-left:3px solid #D3D7D2;color:#3F4541}`;
