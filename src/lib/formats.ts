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

// React (business rules §3): one .jsx/.tsx file with `export default` a component, like Claude makes.
// Runs in the browser: Babel compiles it, React and other packages come from esm.sh, Tailwind from
// its CDN. `@/components/ui/*` gets small stand-ins for the common shadcn/ui parts.
// ponytail: React pinned to 18.3.1 to match what Claude artefacts expect; Babel and Tailwind on major versions.
const REACT = 'https://esm.sh/react@18.3.1';
const REACT_DOM = 'https://esm.sh/react-dom@18.3.1/client?external=react';

/** Stand-ins for shadcn/ui, written without JSX. Each is one module, keyed by its import path. */
const UI = String.raw`
const h = (await import('react')).createElement;
const cx = (...c) => c.filter(Boolean).join(' ');
const el = (tag, base) => ({ className, ...p }) => h(tag, { ...p, className: cx(base, className) });
export const MODULES = {
  card: { Card: el('div', 'rounded-lg border bg-white text-slate-950 shadow-sm'), CardHeader: el('div', 'flex flex-col space-y-1.5 p-6'),
    CardTitle: el('h3', 'text-2xl font-semibold leading-none tracking-tight'), CardDescription: el('p', 'text-sm text-slate-500'),
    CardContent: el('div', 'p-6 pt-0'), CardFooter: el('div', 'flex items-center p-6 pt-0') },
  button: { Button: ({ className, variant = 'default', size = 'default', ...p }) => h('button', { ...p, className: cx('inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:opacity-50',
    { default: 'bg-slate-900 text-white hover:bg-slate-800', destructive: 'bg-red-600 text-white hover:bg-red-700', outline: 'border border-slate-200 bg-white hover:bg-slate-100', secondary: 'bg-slate-100 hover:bg-slate-200', ghost: 'hover:bg-slate-100', link: 'underline-offset-4 hover:underline' }[variant],
    { default: 'h-10 px-4 py-2', sm: 'h-9 px-3', lg: 'h-11 px-8', icon: 'h-10 w-10' }[size], className) }) },
  input: { Input: el('input', 'flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm') },
  textarea: { Textarea: el('textarea', 'flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm') },
  label: { Label: el('label', 'text-sm font-medium leading-none') },
  badge: { Badge: ({ className, variant = 'default', ...p }) => h('span', { ...p, className: cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
    { default: 'bg-slate-900 text-white', secondary: 'bg-slate-100', destructive: 'bg-red-600 text-white', outline: '' }[variant], className) }) },
  alert: { Alert: ({ className, variant, ...p }) => h('div', { role: 'alert', ...p, className: cx('relative w-full rounded-lg border p-4', variant === 'destructive' && 'border-red-500 text-red-600', className) }),
    AlertTitle: el('h5', 'mb-1 font-medium leading-none tracking-tight'), AlertDescription: el('div', 'text-sm') },
  separator: { Separator: ({ className, orientation = 'horizontal', ...p }) => h('div', { role: 'separator', ...p, className: cx('shrink-0 bg-slate-200', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className) }) },
  progress: { Progress: ({ className, value = 0, ...p }) => h('div', { role: 'progressbar', 'aria-valuenow': value, ...p, className: cx('relative h-4 w-full overflow-hidden rounded-full bg-slate-100', className) },
    h('div', { className: 'h-full bg-slate-900 transition-all', style: { width: value + '%' } })) },
};`;

const REACT_BOOT = String.raw`
(async () => {
  const root = document.getElementById('root');
  const fail = (msg) => { root.innerHTML = '<div style="font:15px/1.5 system-ui;padding:24px;color:#8a1c1c"><b>This React artefact could not start.</b><pre style="white-space:pre-wrap"></pre></div>'; root.querySelector('pre').textContent = msg; };
  // Errors while it runs (React then leaves the page empty) show the same plain message.
  addEventListener('error', (e) => { if (!root.childElementCount) fail(e.message); });
  try {
    const blob = (code) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const map = { react: REACT, 'react-dom/client': REACT_DOM, 'react-dom': REACT_DOM };
    const ui = blob(UI);
    const names = 'card button input textarea label badge alert separator progress'.split(' ');
    for (const n of names) map['@/components/ui/' + n] = blob('const { MODULES } = await import(' + JSON.stringify(ui) + '); export const { ' + Object.keys(UI_KEYS[n]).join(', ') + ' } = MODULES.' + n + ';');
    const out = Babel.transform('import * as __R from "react";\n' + SRC, {
      filename: 'App.tsx',
      presets: [['react', { runtime: 'classic', pragma: '__R.createElement', pragmaFrag: '__R.Fragment' }], ['typescript', { isTSX: true, allExtensions: true, onlyRemoveTypeImports: true }]],
    }).code;
    const missing = [];
    const code = out.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"]+)\2/g, (all, pre, q, spec) => {
      if (map[spec] || /^(\.|\/|https?:)/.test(spec)) return all;
      if (spec.startsWith('@/')) { missing.push(spec); return all; }
      return pre + q + 'https://esm.sh/' + spec + '?external=react,react-dom' + q;
    });
    if (missing.length) throw new Error('Shelf does not have these yet: ' + missing.join(', ') + '. Ask your AI to write them into the file.');
    const im = document.createElement('script');
    im.type = 'importmap';
    im.textContent = JSON.stringify({ imports: map });
    document.head.appendChild(im);
    const [{ createElement }, { createRoot }, app] = await Promise.all([import('react'), import('react-dom/client'), import(blob(code))]);
    if (typeof app.default !== 'function') throw new Error('The file needs "export default" with a component.');
    createRoot(root).render(createElement(app.default));
  } catch (e) { fail(e && e.message ? e.message : String(e)); }
})();`;

const UI_KEYS: Record<string, Record<string, 1>> = {
  card: { Card: 1, CardHeader: 1, CardTitle: 1, CardDescription: 1, CardContent: 1, CardFooter: 1 },
  button: { Button: 1 }, input: { Input: 1 }, textarea: { Textarea: 1 }, label: { Label: 1 }, badge: { Badge: 1 },
  alert: { Alert: 1, AlertTitle: 1, AlertDescription: 1 }, separator: { Separator: 1 }, progress: { Progress: 1 },
};

/** Inside an inline <script>: JSON, with "<" escaped so the code can't close the tag. */
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export const reactPage = (src: string, title: string) =>
  `${head(title, 'body{margin:0}')}<body><div id="root"></div>` +
  `<script src="https://cdn.tailwindcss.com"></script>` +
  `<script src="https://unpkg.com/@babel/standalone@7/babel.min.js"></script>` +
  `<script>const SRC = ${js(src)}, REACT = ${js(REACT)}, REACT_DOM = ${js(REACT_DOM)}, UI = ${js(UI)}, UI_KEYS = ${js(UI_KEYS)};${REACT_BOOT}</script></body></html>`;
