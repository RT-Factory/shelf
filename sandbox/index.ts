// The usercontent Worker. Serves artefact files only. Never sets cookies.
// CSP: docs/business-rules.md §5.
const CSP = [
  "default-src 'none'",
  "script-src https: 'unsafe-inline' 'unsafe-eval'",
  "style-src https: 'unsafe-inline'",
  "img-src https: data: blob:",
  "font-src https: data:",
  "media-src https: data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // ponytail: Phase 0 only serves fixed pages. Phase 1 adds GET /<id>/<updated_at> from R2.
    if (url.pathname === '/_test') {
      return new Response(TEST_PAGE, { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return new Response('Hello from the Shelf sandbox', {
      headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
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
