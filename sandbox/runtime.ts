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
    if (e.data.shelfRoom) { const r = rooms.get(e.data.name); if (r) r(e.data); return; }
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

  // Asking an AI (§5d): window.claude.complete() and fetch() to the Anthropic Messages API both go
  // to Shelf, which answers with its own model. Signed-in viewers only.
  const ask = (req) => call('ai', req, 60000);
  window.claude = { complete: async (prompt) => (await ask({ messages: [{ role: 'user', content: String(prompt) }] })).text };
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
  const claudeApi = async (raw) => {
    let body;
    try { body = JSON.parse(raw); } catch { return json({ type: 'error', error: { type: 'invalid_request_error', message: 'Send JSON.' } }, 400); }
    let r;
    try { r = await ask({ messages: body.messages, system: body.system, max_tokens: body.max_tokens }); }
    catch (e) { return json({ type: 'error', error: { type: 'api_error', message: e.message } }, 400); }
    const msg = { id: 'msg_shelf', type: 'message', role: 'assistant', model: r.model, content: [{ type: 'text', text: r.text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } };
    if (!body.stream) return json(msg);
    // Streaming: the whole answer as one delta, in the same event shapes.
    const ev = (type, data) => 'event: ' + type + '\\ndata: ' + JSON.stringify({ type, ...data }) + '\\n\\n';
    const sse = ev('message_start', { message: { ...msg, content: [] } }) + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) +
      ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: r.text } }) + ev('content_block_stop', { index: 0 }) +
      ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 0 } }) + ev('message_stop', {});
    return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } });
  };
  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) return realFetch(input, init);
    if (url.hostname === 'api.anthropic.com' && url.pathname === '/v1/messages' && req.method === 'POST') return claudeApi(await req.text());
    if (req.method !== 'GET') throw new TypeError('Shelf only lets artefacts read from the web, not send to it.');
    const r = await call('fetch', url.href, 20000).catch((e) => { throw new TypeError(e.message); });
    return new Response(r.status === 204 || r.status === 304 ? null : r.body, { status: r.status, headers: { 'Content-Type': r.type } });
  };

  // Live rooms (§5e): Shelf's page holds the connection and passes messages in and out.
  // const room = await shelf.room.join('game-1'); room.send(msg); room.on('message', (msg, from) => …);
  // room.on('people', (list) => …); room.on('error', (e) => …); room.on('closed', (e) => …); room.leave().
  // shelf.room.invited() is the room name from an invite link (or null). room.link is that link.
  const rooms = new Map();
  const join = async (name) => {
    name = String(name);
    const h = await call('room', { op: 'join', name });
    const fns = { message: [], people: [], error: [], closed: [] };
    const fire = (t, ...a) => fns[t].forEach((f) => { try { f(...a); } catch (e) { console.error(e); } });
    const room = {
      name, you: h.you, people: h.people, link: h.link,
      canSend: true, // artefacts made before guests could play still read this
      send: (msg) => call('room', { op: 'send', name, msg }),
      on: (t, f) => { if (fns[t] && typeof f === 'function') fns[t].push(f); return room; },
      leave: () => { rooms.delete(name); return call('room', { op: 'leave', name }); },
    };
    rooms.set(name, (m) => {
      if (m.type === 'hello') { Object.assign(room, { you: m.you, people: m.people }); fire('people', m.people); }
      else if (m.type === 'people') { room.people = m.list; fire('people', m.list); }
      else if (m.type === 'message') fire('message', m.msg, m.from);
      else if (m.type === 'error') fire('error', new Error(m.error));
      else if (m.type === 'closed') { rooms.delete(name); fire('closed', new Error(m.error)); }
    });
    return room;
  };

  window.shelf = { call, room: { join, invited: () => call('room', { op: 'invited' }) } };
})();`;
