// Main-site side of the Shelf runtime (sandbox/runtime.ts). Artefact frames ask; this page decides.
// A message is only answered when it comes from a frame marked data-bridge, and every answer is
// about that frame's own artefact (data-artefact). Tiles have no data-bridge, so they get nothing.

type Handler = (data: unknown, artefact: string) => Promise<unknown>;
const handlers: Record<string, Handler> = {};

export function on(type: string, h: Handler) {
  handlers[type] = h;
}

let started = false;
export function start() {
  if (started) return;
  started = true;
  addEventListener('message', async (e) => {
    const m = e.data as { shelf?: number; id?: number; type?: string; data?: unknown } | null;
    if (!m || m.shelf !== 1 || typeof m.id !== 'number' || typeof m.type !== 'string') return;
    const frame = [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-bridge]')].find((f) => f.contentWindow === e.source);
    const h = Object.hasOwn(handlers, m.type) ? handlers[m.type] : undefined;
    if (!frame || !h) return;
    const reply = (r: { value?: unknown; error?: string }) =>
      // The frame's origin is opaque ("null"), so '*' is the only target. The reply only ever holds this artefact's own data.
      (e.source as Window).postMessage({ shelfReply: 1, id: m.id, ...r }, '*');
    try {
      reply({ value: await h(m.data, frame.dataset.artefact!) });
    } catch (err) {
      reply({ error: err instanceof Error ? err.message : 'Something went wrong.' });
    }
  });
}

// §5: links open in a new tab, only after the viewer says yes.
let asking = false;
on('open', async (data) => {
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
  document.body.append(d);
  d.showModal();
  const ok = await new Promise<boolean>((res) => d.addEventListener('close', () => res(d.returnValue === 'go'), { once: true }));
  d.remove();
  asking = false;
  if (ok) window.open(url.href, '_blank', 'noopener,noreferrer');
  return ok;
});
