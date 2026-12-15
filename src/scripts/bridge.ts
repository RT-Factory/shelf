// Main-site side of the Shelf runtime (sandbox/runtime.ts). Artefact frames ask; this page decides.
// A message is only answered when it comes from a frame marked data-bridge, and every answer is
// about that frame's own artefact (data-artefact). Tiles (data-bridge="tile") may only read.

import { RULES } from '../lib/rules';

type Handler = (data: unknown, artefact: string, tile: boolean) => Promise<unknown>;
const handlers: Record<string, Handler> = {};

export function on(type: string, h: Handler) {
  handlers[type] = h;
}

let started = false;
export function start() {
  if (started) return;
  started = true;
  const frames = () => [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-bridge]')];
  // Handshake (see sandbox/runtime.ts): say "ready" now, and again to any frame that says hello later.
  for (const f of frames()) f.contentWindow?.postMessage({ shelfReady: 1 }, '*');
  addEventListener('message', async (e) => {
    const m = e.data as { shelf?: number; shelfHello?: number; id?: number; type?: string; data?: unknown } | null;
    if (m?.shelfHello) {
      if (frames().some((f) => f.contentWindow === e.source)) (e.source as Window).postMessage({ shelfReady: 1 }, '*');
      return;
    }
    if (!m || m.shelf !== 1 || typeof m.id !== 'number' || typeof m.type !== 'string') return;
    const frame = frames().find((f) => f.contentWindow === e.source);
    const h = Object.hasOwn(handlers, m.type) ? handlers[m.type] : undefined;
    if (!frame || !h) return;
    const reply = (r: { value?: unknown; error?: string }) =>
      // The frame's origin is opaque ("null"), so '*' is the only target. The reply only ever holds this artefact's own data.
      (e.source as Window).postMessage({ shelfReply: 1, id: m.id, ...r }, '*');
    try {
      reply({ value: await h(m.data, frame.dataset.artefact!, frame.dataset.bridge === 'tile') });
    } catch (err) {
      reply({ error: err instanceof Error ? err.message : 'Something went wrong.' });
    }
  });
}

// §5: links open in a new tab, only after the viewer says yes.
let asking = false;
on('open', async (data, _id, tile) => {
  if (tile) return false;
  const url = typeof data === 'string' ? new URL(data) : null;
  if (!url || !/^https?:$/.test(url.protocol) || asking) return false;
  asking = true;
  const d = document.createElement('dialog');
  d.className = 'card leave';
  d.setAttribute('aria-labelledby', 'leave-h');
  d.innerHTML = `<h2 id="leave-h">You’re leaving Shelf</h2><p>This artefact wants to open another website:</p><p class="url"></p>
    <p class="muted small">Only go on if you trust it. Never type a password you got from an artefact.</p>
    <form method="dialog" class="row"><button class="btn primary" value="go">Open it</button><button class="btn outline" value="stay" autofocus>Stay here</button></form>`;
  d.querySelector('.url')!.textContent = url.href;
  document.body.appendChild(d); // not append(): the Workers types clash with the DOM one here
  d.showModal();
  const ok = await new Promise<boolean>((res) => d.addEventListener('close', () => res(d.returnValue === 'go'), { once: true }));
  d.remove();
  asking = false;
  if (ok) window.open(url.href, '_blank', 'noopener,noreferrer');
  return ok;
});

// §5a: remembering things for this viewer, in this browser. The Publish preview keeps it in memory only.
const previewStore = new Map<string, string>();
const store = (id: string) =>
  id === 'preview'
    ? { get: (k: string) => previewStore.get(k) ?? null, set: (k: string, v: string) => void previewStore.set(k, v), del: (k: string) => void previewStore.delete(k), keys: () => [...previewStore.keys()] }
    : {
        get: (k: string) => localStorage.getItem(k),
        set: (k: string, v: string) => localStorage.setItem(k, v),
        del: (k: string) => localStorage.removeItem(k),
        keys: () => Object.keys(localStorage),
      };
const bytes = (s: string) => new TextEncoder().encode(s).length;
const FULL = 'This artefact has saved too much on this device.';

on('ls-save', async (data, id, tile) => {
  if (tile || !data || typeof data !== 'object' || Object.values(data).some((v) => typeof v !== 'string')) return false;
  const json = JSON.stringify(data);
  if (bytes(json) > RULES.localStorageBytes) throw new Error(FULL);
  const s = store(id);
  if (json === '{}') s.del(`shelf:ls:${id}`);
  else s.set(`shelf:ls:${id}`, json);
  return true;
});

type KvRequest = { op: 'get' | 'set' | 'delete' | 'list'; key?: string; value?: string; prefix?: string; shared?: boolean };

// §5b: shared data lives on the server (src/pages/api/a/[id]/shared.ts). The preview fakes it in memory.
const previewShared = new Map<string, string>();
async function shared(r: KvRequest, id: string) {
  if (id === 'preview') {
    if (r.op === 'get') return previewShared.has(r.key!) ? { key: r.key, value: previewShared.get(r.key!), shared: true } : null;
    if (r.op === 'set') return previewShared.set(r.key!, String(r.value)), { key: r.key, value: r.value, shared: true };
    if (r.op === 'delete') return previewShared.delete(r.key!), { key: r.key, deleted: true, shared: true };
    return { keys: [...previewShared.keys()].filter((k) => k.startsWith(r.prefix ?? '')), prefix: r.prefix ?? '', shared: true };
  }
  const res = await fetch(`/api/a/${encodeURIComponent(id)}/shared`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: r.op, key: r.key, value: r.value, prefix: r.prefix }),
  });
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(body?.error ?? 'Shelf could not save that.');
  return body;
}

on('kv', async (data, id, tile) => {
  const r = data as KvRequest;
  if (!r || !['get', 'set', 'delete', 'list'].includes(r.op)) throw new Error('Unknown storage call.');
  if (tile && r.op !== 'get' && r.op !== 'list') throw new Error('Open the artefact to save.');
  if (r.op !== 'list' && (typeof r.key !== 'string' || !r.key || r.key.length > RULES.storageKeyMax))
    throw new Error(`Keys are 1 to ${RULES.storageKeyMax} characters.`);
  if (r.shared) return shared(r, id);
  const s = store(id);
  const prefix = `shelf:kv:${id}:`;
  if (r.op === 'get') {
    const v = s.get(prefix + r.key);
    return v === null ? null : { key: r.key, value: v, shared: false };
  }
  if (r.op === 'set') {
    if (typeof r.value !== 'string') throw new Error('Values must be text.');
    const used = s.keys().filter((k) => k.startsWith(prefix) && k !== prefix + r.key).reduce((n, k) => n + bytes(k) + bytes(s.get(k) ?? ''), 0);
    if (used + bytes(prefix + r.key) + bytes(r.value) > RULES.storageBytes) throw new Error(FULL);
    s.set(prefix + r.key, r.value);
    return { key: r.key, value: r.value, shared: false };
  }
  if (r.op === 'delete') {
    s.del(prefix + r.key);
    return { key: r.key, deleted: true, shared: false };
  }
  const p = prefix + (r.prefix ?? '');
  return { keys: s.keys().filter((k) => k.startsWith(p)).map((k) => k.slice(prefix.length)), prefix: r.prefix ?? '', shared: false };
});

// §5c: reading from the web, through src/pages/api/fetch.ts. Tiles may read too: it only reads.
on('fetch', async (data) => {
  if (typeof data !== 'string') throw new Error('That is not a web address.');
  const res = await fetch(`/api/fetch?url=${encodeURIComponent(data)}`);
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok || !body) throw new Error(body?.error ?? 'Shelf could not read that.');
  return body;
});

// §5d: asking an AI, through src/pages/api/ai.ts. Never from tiles. The first time, the page says
// which AI answers, so nobody thinks it is Claude or ChatGPT.
let told = false;
on('ai', async (data, id, tile) => {
  if (tile) throw new Error('Open the artefact to use its AI.');
  const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(data as object), artefact: id }) });
  const body = (await res.json().catch(() => null)) as { error?: string; text?: string; model?: string } | null;
  if (!res.ok || !body) throw new Error(body?.error ?? 'The AI did not answer.');
  if (!told) {
    told = true;
    const frame = document.querySelector<HTMLIFrameElement>(`iframe[data-bridge][data-artefact="${CSS.escape(id)}"]`);
    const note = document.createElement('p');
    note.className = 'ai-note';
    note.setAttribute('role', 'status');
    note.textContent = `This artefact uses AI. The answers come from ${RULES.aiModelName}, not from Claude or ChatGPT. They can be wrong.`;
    const at = frame?.closest('.mat') ?? frame;
    at?.parentNode?.insertBefore(note, at.nextSibling); // not after(): the Workers types clash with the DOM one
  }
  return body;
});
