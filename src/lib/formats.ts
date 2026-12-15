// Code types that become an HTML page for the sandbox (business rules §3).
// Pure string work, so the Publish page uses the same code for its preview.
// Markdown is in markdown.ts: it needs the server-side sanitiser.

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const head = (title: string, css: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${css}</style></head>`;

export const svgPage = (svg: string, title: string) =>
  `${head(title, 'html,body{margin:0;height:100%}body{display:grid;place-items:center;background:#fff}body>svg{max-width:100%;max-height:100vh;height:auto}')}<body>${svg.replace(/^\s*<\?xml[^>]*>/, '')}</body></html>`;

// ponytail: Mermaid pinned to major 11 on jsDelivr; bump the major by hand.
export const mermaidPage = (src: string, title: string) =>
  `${head(title, 'body{margin:0;padding:24px;background:#fff;font:16px system-ui,sans-serif}.mermaid{display:flex;justify-content:center}')}<body><pre class="mermaid">${escapeHtml(src)}</pre><script type="module">import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';mermaid.initialize({startOnLoad:true,securityLevel:'strict'});</script></body></html>`;
