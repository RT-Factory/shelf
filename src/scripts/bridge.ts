// Main-site side of the Shelf runtime (sandbox/runtime.ts). Artefact frames ask; this page decides.
// A message is only answered when it comes from a frame marked data-bridge, and every answer is
// about that frame's own artefact (data-artefact). Tiles (data-bridge="tile") may only read.

import { RULES } from '../lib/rules';

type Handler = (data: unknown, artefact: string, tile: boolean, win: Window) => Promise<unknown>;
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
      if (!frames().some((f) => f.contentWindow === e.source)) return;
      leaveAll(e.source as Window); // the frame loaded a new page, so its rooms go
      (e.source as Window).postMessage({ shelfReady: 1 }, '*');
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
      reply({ value: await h(m.data, frame.dataset.artefact!, frame.dataset.bridge === 'tile', e.source as Window) });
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
    note(id).textContent = `This artefact uses AI. The answers come from ${RULES.aiModelName}, not from Claude or ChatGPT. They can be wrong.`;
  }
  return body;
});

/** A line under the artefact's frame. */
function note(id: string) {
  const frame = document.querySelector<HTMLIFrameElement>(`iframe[data-bridge][data-artefact="${CSS.escape(id)}"]`);
  const p = document.createElement('p');
  p.className = 'ai-note';
  p.setAttribute('role', 'status');
  const at = frame?.closest('.mat') ?? frame;
  at?.parentNode?.insertBefore(p, at.nextSibling); // not after(): the Workers types clash with the DOM one
  return p;
}

// §5e: live rooms. The socket opens here, in Shelf's own page, never in the frame (AGENTS.md rule 1).
// Messages to the frame: { shelfRoom: 1, name, type: 'hello' | 'people' | 'message' | 'error' | 'closed', ... }.
interface Hello { you: { id: string; name: string }; people: unknown[] }
interface Live { ws: WebSocket | null; left: boolean }
const rooms = new Map<Window, Map<string, Live>>();
const roomsOf = (win: Window) => rooms.get(win) ?? rooms.set(win, new Map()).get(win)!;
function leaveAll(win: Window) {
  for (const live of rooms.get(win)?.values() ?? []) (live.left = true), live.ws?.close(1000);
  rooms.delete(win);
  invite();
}
addEventListener('pagehide', () => [...rooms.keys()].forEach(leaveAll));
const ROOM_NAME = /^[\w-]{1,64}$/;
const invitedTo = () => {
  const name = new URLSearchParams(location.search).get('room');
  return name && ROOM_NAME.test(name) ? name : null;
};

/** The line under the frame: what the room sees, and the link that brings a friend into it. No link = not in a room. */
let line: HTMLElement | null = null;
let link: string | undefined;
function invite(id?: string, name?: string) {
  link = id && name ? `${location.origin}/a/${encodeURIComponent(id)}?room=${name}` : undefined;
  // iPhones open full screen as its own page: take the room along, there and back.
  document.querySelectorAll<HTMLAnchorElement>('a[data-fullscreen], a[data-back]').forEach((a) => (a.search = link ? `?room=${name}` : ''));
  if (!line && link) {
    line = note(id!);
    line.textContent = 'People in this room see what you send. Don’t send private details. ';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn outline sm';
    b.addEventListener('click', () => {
      const url = link;
      if (!url) return;
      // No clipboard: show the link, so it can be copied by hand.
      const copied = navigator.clipboard?.writeText(url) ?? Promise.reject();
      copied.then(() => (b.textContent = 'Invite link copied'), () => (b.textContent = url));
    });
    line.appendChild(b);
  }
  const b = line?.querySelector('button');
  if (b) (b.hidden = !link), (b.textContent = 'Copy invite link');
}
function drop(win: Window, name: string) {
  roomsOf(win).delete(name);
  if (link?.endsWith(`?room=${name}`)) invite(); // still in another room: keep that one's link
}

/** Opens the socket. Resolves on the room's hello. A dropped connection is tried again once. */
function connect(id: string, name: string, live: Live, win: Window, again = false): Promise<Hello> {
  const tell = (type: string, rest: object) => win.postMessage({ shelfRoom: 1, name, type, ...rest }, '*');
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/a/${encodeURIComponent(id)}/room/${name}`);
    live.ws = ws;
    let open = false;
    ws.onmessage = (e) => {
      let m: { t?: string; list?: unknown[]; from?: unknown; data?: string; error?: string } & Partial<Hello>;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'hello') {
        open = true;
        if (again) tell('hello', { you: m.you, people: m.people });
        resolve(m as Hello);
      } else if (m.t === 'people') tell('people', { list: m.list });
      else if (m.t === 'error') tell('error', { error: m.error });
      else if (m.t === 'closed') {
        live.left = true;
        ws.close(1000);
        drop(win, name);
        tell('closed', { error: m.error });
      }
      else if (m.t === 'msg') {
        try { tell('message', { msg: JSON.parse(m.data!), from: m.from }); } catch {}
      }
    };
    ws.onclose = (e) => {
      if (live.left || live.ws !== ws) return;
      const reason = e.code >= 4000 && e.reason ? e.reason : 'The connection to the room dropped.';
      if (open && e.code < 4000 && !again)
        return void connect(id, name, live, win, true).catch((err: Error) => (drop(win, name), tell('closed', { error: err.message })));
      drop(win, name);
      if (open) tell('closed', { error: reason });
      else reject(new Error(reason));
    };
  });
}

type RoomRequest = { op?: 'invited' | 'join' | 'send' | 'leave'; name?: unknown; msg?: unknown };
on('room', async (data, id, tile, win) => {
  const r = (data ?? {}) as RoomRequest;
  if (r.op === 'invited') return tile || id === 'preview' ? null : invitedTo();
  if (tile) throw new Error('Open the artefact to join a room.');
  const name = String(r.name ?? '');
  if (!ROOM_NAME.test(name)) throw new Error('Room names are 1 to 64 letters, numbers, - or _.');
  const mine = roomsOf(win);
  if (r.op === 'join') {
    const old = mine.get(name);
    if (old) (old.left = true), old.ws?.close(1000);
    if (id === 'preview') {
      // The Publish preview: a room with only you in it, never shared with the live artefact.
      mine.set(name, { ws: null, left: false });
      const you = { id: 'you', name: 'You' };
      return { you, people: [you], link: null };
    }
    const live: Live = { ws: null, left: false };
    mine.set(name, live);
    const hello = await connect(id, name, live, win);
    invite(id, name);
    return { ...hello, link };
  }
  const live = mine.get(name);
  if (!live) throw new Error('Join the room first.');
  if (r.op === 'leave') {
    live.left = true;
    live.ws?.close(1000);
    drop(win, name);
    return true;
  }
  if (r.op !== 'send') throw new Error('Unknown room call.');
  // The room checks all of this too (src/room.ts). This is only so the artefact hears sooner.
  const text = JSON.stringify(r.msg ?? null);
  if (bytes(text) > RULES.roomMessageBytes) throw new Error(`One message can be up to ${RULES.roomMessageBytes / 1024} KB.`);
  if (!live.ws) return true; // the preview: nobody else is there
  if (live.ws.readyState !== WebSocket.OPEN) throw new Error('Not connected to the room.');
  live.ws.send(text);
  return true;
});
