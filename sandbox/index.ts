// The usercontent Worker. Serves artefact files from R2. Never sets cookies, never reads D1.
// CSP: docs/business-rules.md §5.

import { inject, runtimeTag } from './runtime';
import { checkToken } from './sign';

interface Env {
  FILES: R2Bucket;
  SITE_URL: string;
  /** Shared with the main site (sandbox/sign.ts). Not set: every artefact is refused. */
  FRAME_SECRET: string;
}

const csp = (site: string) =>
  [
    "default-src 'none'",
    // 'self': an artefact's own files (§3). Production is https: anyway; dev is http.
    "script-src 'self' https: 'unsafe-inline' 'unsafe-eval' blob:", // blob: for React artefacts' compiled modules
    "style-src 'self' https: 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "font-src 'self' https: data:",
    "media-src 'self' https: data: blob:",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    `frame-ancestors ${site}`, // only the main site may frame artefacts
  ].join('; ');

const headers = (env: Env, type: string) => ({
  'Content-Security-Policy': csp(env.SITE_URL),
  'Content-Type': type,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  Vary: 'Sec-Fetch-Dest',
  'X-Robots-Tag': 'noindex, nofollow', // artefacts are found through the main site, never here
});

const text = (env: Env, body: string, status = 200) =>
  new Response(body, { status, headers: headers(env, 'text/plain; charset=utf-8') });

// Path: /<id>/<token>[/] is the page, /<id>/<token>/<name> one of its files (§3). The token is
// "<updated_at>.<signature>" (sandbox/sign.ts). Names are plain (no folders), checked on publish.
const ARTEFACT = /^\/([A-Za-z0-9_-]{10,32})\/([\w.-]+?)\/?$/;
const ASSET = /^\/([A-Za-z0-9_-]{10,32})\/([\w.-]+)\/([A-Za-z0-9][\w.-]{0,99})$/;

/** A link the main site signed, for the version the files are now at. Hidden ones are refused. */
async function allowed(env: Env, id: string, token: string, page: { customMetadata?: Record<string, string> } | null) {
  const v = await checkToken(env.FRAME_SECRET, id, token);
  // ponytail: pages published before signing have no stored version; their next edit adds one.
  return !!page && !!v && !page.customMetadata?.hidden && (!page.customMetadata?.v || page.customMetadata.v === v);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return text(env, 'Method not allowed', 405);

    if (url.pathname === '/robots.txt') return text(env, 'User-agent: *\nDisallow: /\n');
    if (url.pathname === '/_test') return new Response(TEST_PAGE, { headers: headers(env, 'text/html; charset=utf-8') });
    if (url.pathname === '/_preview')
      return new Response(PREVIEW_PAGE(env.SITE_URL), { headers: headers(env, 'text/html; charset=utf-8') });

    const asset = ASSET.exec(url.pathname);
    if (asset) {
      if (request.headers.get('Sec-Fetch-Dest') === 'document') return text(env, `Open this on ${env.SITE_URL}/a/${asset[1]}`, 403);
      // A hidden artefact's files are refused too. The flags live on its page (src/lib/db.ts setFileHidden).
      const page = await env.FILES.head(`a/${asset[1]}/page.html`);
      const obj = (await allowed(env, asset[1], asset[2], page)) ? await env.FILES.get(`a/${asset[1]}/files/${asset[3]}`) : null;
      if (!obj) return text(env, 'Not found.', 404);
      const type = obj.httpMetadata?.contentType ?? 'application/octet-stream';
      const body = type.startsWith('text/html') ? inject(await obj.text(), runtimeTag(env.SITE_URL)) : obj.body;
      return new Response(body, { headers: { ...headers(env, type), 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }

    const m = ARTEFACT.exec(url.pathname);
    if (!m) return text(env, 'Hello from the Shelf sandbox');

    // §5: never the sandbox URL as a top page. Browsers send Sec-Fetch-Dest; old ones are let through.
    if (request.headers.get('Sec-Fetch-Dest') === 'document')
      return text(env, `Open this on ${env.SITE_URL}/a/${m[1]}`, 403);

    const obj = await env.FILES.get(`a/${m[1]}/page.html`);
    if (!(await allowed(env, m[1], m[2], obj))) return text(env, 'This artefact is gone.', 404);
    return new Response(inject(await obj.text(), runtimeTag(env.SITE_URL)), {
      headers: { ...headers(env, 'text/html; charset=utf-8'), 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  },
};

// Tries to read the parent page and writes what happened. Used by tests/sandbox.spec.ts.
const TEST_PAGE = `<!doctype html><meta charset="utf-8"><title>Sandbox test</title>
<p id="out">checking</p>
<script>
  let result;
  try { result = 'read:' + parent.document.title; } catch (e) { result = 'blocked'; }
  document.getElementById('out').textContent = result;
</script>`;

// Publish preview: the main site posts the unsaved code here, so it runs on this domain, not the
// main one (AGENTS.md rule 1). The parent reloads this frame for each new version.
const PREVIEW_PAGE = (site: string) => `<!doctype html><meta charset="utf-8"><title>Preview</title>
<script>
  const TAG = ${JSON.stringify(runtimeTag(site)).replace(/</g, '\\u003c')};
  // Same as inject() in runtime.ts.
  const inject = (html) => { const m = /^\\s*<!doctype[^>]*>/i.exec(html); return m ? m[0] + TAG + html.slice(m[0].length) : TAG + html; };
  addEventListener('message', (e) => {
    if (e.origin !== ${JSON.stringify(site)} || typeof e.data?.previewHtml !== 'string') return;
    document.open(); document.write(inject(e.data.previewHtml)); document.close();
  }, { once: true });
  parent.postMessage({ previewReady: true }, ${JSON.stringify(site)});
</script>`;
