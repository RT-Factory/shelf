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
  // Handshake: this page can start before the main page listens, so calls wait for "ready".
  let ready = false;
  const queue = [];
  const send = (m) => (ready ? parent.postMessage(m, SITE) : queue.push(m));
  parent.postMessage({ shelfHello: 1 }, SITE);
  const call = (type, data, wait = 15000) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    send({ shelf: 1, id, type, data });
    setTimeout(() => waiting.delete(id) && reject(new Error('Shelf did not answer.')), wait);
  });
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== SITE || !e.data) return;
    if (e.data.shelfReady && !ready) { ready = true; queue.splice(0).forEach((m) => parent.postMessage(m, SITE)); return; }
    if (!e.data.shelfReply) return;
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

  // Remembering things (§5a). localStorage and sessionStorage can't work in a locked frame, so
  // they are stand-ins kept in memory. localStorage is saved by the main site for this viewer and
  // comes back in the frame address (#shelf=...) when the page opens.
  const memory = (seed, save) => {
    const m = new Map(Object.entries(seed || {}));
    // Saves once per burst of changes, straight after the code that made them.
    let dirty = false;
    const changed = () => { if (save && !dirty) { dirty = true; queueMicrotask(() => { dirty = false; call('ls-save', Object.fromEntries(m)).catch(() => {}); }); } };
    const api = {
      get length() { return m.size; },
      key: (i) => [...m.keys()][i] ?? null,
      getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => { m.set(String(k), String(v)); changed(); },
      removeItem: (k) => { m.delete(String(k)); changed(); },
      clear: () => { m.clear(); changed(); },
    };
    return new Proxy(api, {
      get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? t.getItem(k) ?? undefined : undefined),
      set: (t, k, v) => { t.setItem(k, v); return true; },
      deleteProperty: (t, k) => { t.removeItem(k); return true; },
      has: (t, k) => k in t || m.has(String(k)),
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (t, k) => (m.has(String(k)) ? { value: m.get(String(k)), enumerable: true, configurable: true, writable: true } : undefined),
    });
  };
  let seed = {};
  if (location.hash.startsWith('#shelf=')) {
    try { seed = JSON.parse(decodeURIComponent(location.hash.slice(7))); } catch {}
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  }
  for (const [name, store] of [['localStorage', memory(seed, true)], ['sessionStorage', memory({}, false)]])
    try { Object.defineProperty(window, name, { value: store, configurable: true }); } catch {}

  // Claude-style storage: window.storage.get/set/delete/list. Values are strings.
  // shared = false: only this viewer. shared = true: everyone who opens this artefact.
  const kv = (op, args) => call('kv', { op, ...args });
  window.storage = {
    get: (key, shared = false) => kv('get', { key: String(key), shared: !!shared }),
    set: (key, value, shared = false) => kv('set', { key: String(key), value: String(value), shared: !!shared }),
    delete: (key, shared = false) => kv('delete', { key: String(key), shared: !!shared }),
    list: (prefix = '', shared = false) => kv('list', { prefix: String(prefix ?? ''), shared: !!shared }),
  };

  // Reading from the web (§5c): fetch() to another site goes through Shelf, which only reads (GET)
  // from approved sites. connect-src stays 'none', so nothing else can leave this page that way.
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) return realFetch(input, init);
    if (req.method !== 'GET') throw new TypeError('Shelf only lets artefacts read from the web, not send to it.');
    const r = await call('fetch', url.href, 20000).catch((e) => { throw new TypeError(e.message); });
    return new Response(r.status === 204 || r.status === 304 ? null : r.body, { status: r.status, headers: { 'Content-Type': r.type } });
  };

  window.shelf = { call };
})();`;
