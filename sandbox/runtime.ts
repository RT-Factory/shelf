// The Shelf runtime. The sandbox Worker puts it at the top of every artefact page, before the
// artefact's own code. It talks to the main site only by postMessage; the frame stays locked
// (AGENTS.md rule 1) and this domain still has no cookies or login (rule 2).
// The main site's side is src/scripts/bridge.ts. Keep the message names in step.

// Inline, not a src: the sandbox CSP only allows https: and inline scripts, and dev runs on http.
export const runtimeTag = (site: string) => `<script>${runtime(site)}</script>`;

/** Put the runtime first, after the doctype so the page keeps standards mode. */
export function inject(html: string, tag: string) {
  const m = /^\s*<!doctype[^>]*>/i.exec(html);
  return m ? m[0] + tag + html.slice(m[0].length) : tag + html;
}

export const runtime = (site: string) => `(() => {
  const SITE = ${JSON.stringify(site)};
  let next = 0;
  const waiting = new Map();
  const call = (type, data) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    parent.postMessage({ shelf: 1, id, type, data }, SITE);
  });
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== SITE || !e.data || !e.data.shelfReply) return;
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data.value);
  });

  // Links to other sites open in a new tab after Shelf asks the viewer (business rules §5).
  const web = (u) => { try { const url = new URL(u, location.href); return /^https?:$/.test(url.protocol) && url.origin !== location.origin ? url.href : null; } catch { return null; } };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || a.hasAttribute('download')) return;
    const url = web(a.href);
    if (!url) return;
    e.preventDefault();
    call('open', url);
  }, true);
  // Only after a click or key press, so an artefact can't pop the question up by itself.
  window.open = (u) => { const url = u && web(String(u)); if (url && navigator.userActivation.isActive) call('open', url); return null; };

  window.shelf = { call };
})();`;
