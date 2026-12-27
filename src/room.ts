// Live rooms (business rules §5e, implementation plan Phase 4). One Room per artefact + room name.
// The socket is opened by the main site's page (src/scripts/bridge.ts), never by the frame, so the
// frame keeps connect-src 'none' (AGENTS.md rules 1 and 2 unchanged).
// A room passes messages on and keeps nothing. Hibernation means a quiet room costs nothing.
import { DurableObject, env } from 'cloudflare:workers';
import { auth } from './lib/auth';
import { canOpen, getArtefact } from './lib/db';
import { RULES } from './lib/rules';
import { SITE_URL } from './lib/site';

/** What a room knows about one socket. `id` is per room: never an email or user id. */
interface Who { id: string; name: string; guest?: boolean; at: number }

export const ROOM_PATH = /^\/api\/a\/([^/]+)\/room\/([^/]*)$/;
export const ROOM_NAME = /^[\w-]{1,64}$/;

const roomOf = (artefact: string, name: string) => env.ROOM.get(env.ROOM.idFromName(`${artefact}/${name}`));
const listOf = (artefact: string) => env.ROOMS.get(env.ROOMS.idFromName(artefact));
const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Refusals the page can read: a socket that closes at once, with the reason (4000–4999). */
function refuse(reason: string) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(4000, reason);
  return new Response(null, { status: 101, webSocket: client });
}

/** GET /api/a/<id>/room/<name>. Runs before Astro (src/worker.ts): Astro can't pass on a 101. */
export async function roomRequest(req: Request, id: string, name: string) {
  if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Open this with a WebSocket.', { status: 426 });
  // Only Shelf's own pages, so another site can't join with the viewer's cookie.
  if (req.headers.get('Origin') !== new URL(SITE_URL).origin) return new Response('Not allowed.', { status: 403 });
  if (!ROOM_NAME.test(name)) return refuse('Room names are 1 to 64 letters, numbers, - or _.');
  const user = (await auth.api.getSession({ headers: req.headers }))?.user;
  if (!canOpen(await getArtefact(id), user?.id)) return refuse('This artefact is gone.');
  if (!(await listOf(id).enter(id, name))) return refuse('This artefact has too many rooms open. Try again later.');
  const who: Who = { id: crypto.randomUUID().slice(0, 8), name: user?.name ?? 'Guest', guest: !user, at: Date.now() };
  return roomOf(id, name).fetch('https://room/', { headers: { Upgrade: 'websocket', 'X-Shelf-Who': JSON.stringify(who) } });
}

export class Room extends DurableObject<Env> {
  // ponytail: send times live in memory, so they reset when the room hibernates. A room only
  // hibernates when it is quiet, and a quiet room has nobody to slow down.
  private sent = new Map<string, number[]>();

  async fetch(req: Request) {
    const who = JSON.parse(req.headers.get('X-Shelf-Who')!) as Who;
    const [client, server] = Object.values(new WebSocketPair());
    const full = this.people().length >= RULES.roomPeople;
    this.ctx.acceptWebSocket(server);
    if (full) {
      server.close(4001, 'This room is full.');
    } else {
      if (who.guest) {
        // Signed out: "Guest 1", "Guest 2"… the lowest number free in this room.
        const names = new Set(this.people().map((p) => p.name));
        let n = 1;
        while (names.has(`Guest ${n}`)) n++;
        who.name = `Guest ${n}`;
      }
      server.serializeAttachment(who);
      server.send(JSON.stringify({ t: 'hello', you: { id: who.id, name: who.name }, people: this.people() }));
      this.tell(server);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    const who = ws.deserializeAttachment() as Who | null;
    if (!who) return;
    const no = (error: string) => ws.send(JSON.stringify({ t: 'error', error }));
    if (typeof msg !== 'string') return no('Send text.');
    if (bytes(msg) > RULES.roomMessageBytes) return no(`One message can be up to ${RULES.roomMessageBytes / 1024} KB.`);
    const now = Date.now();
    const recent = (this.sent.get(who.id) ?? []).filter((t) => now - t < 1000);
    if (recent.length >= RULES.roomMessagesPerSecond) return no(`Too fast: up to ${RULES.roomMessagesPerSecond} messages a second. Some were dropped.`);
    recent.push(now);
    this.sent.set(who.id, recent);
    const out = JSON.stringify({ t: 'msg', from: { id: who.id, name: who.name }, data: msg });
    for (const s of this.ctx.getWebSockets()) if (s !== ws && s.deserializeAttachment()) s.send(out);
  }

  async webSocketClose(ws: WebSocket) {
    this.sent.delete((ws.deserializeAttachment() as Who | null)?.id ?? '');
    this.tell(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.tell(ws);
  }

  /** Everyone in the room, oldest first, so every page agrees who came first. */
  private people(skip?: WebSocket) {
    return this.ctx
      .getWebSockets()
      .filter((s) => s !== skip && s.readyState === WebSocket.OPEN)
      .map((s) => s.deserializeAttachment() as Who | null)
      .filter((w): w is Who => !!w)
      .sort((a, b) => a.at - b.at)
      .map((w) => ({ id: w.id, name: w.name }));
  }

  /** Sends the people list to everyone. `changed` is the socket that came or went. */
  private tell(changed: WebSocket) {
    const gone = changed.readyState !== WebSocket.OPEN;
    const out = JSON.stringify({ t: 'people', list: this.people(gone ? changed : undefined) });
    for (const s of this.ctx.getWebSockets()) if (s.readyState === WebSocket.OPEN && s.deserializeAttachment()) s.send(out);
  }

  /** How many people are in the room. RoomList asks when it is at the cap. */
  async count() {
    return this.people().length;
  }

  async closeAll(reason: string) {
    // A close started outside a socket event did not reach the browser in workerd (2026-12), so
    // say it in a message first. The bridge closes its end when it gets one.
    for (const s of this.ctx.getWebSockets()) {
      s.send(JSON.stringify({ t: 'closed', error: reason }));
      s.close(4002, reason);
    }
  }
}

/** The rooms one artefact has open: for the cap (§5e) and to close them all on hide or delete. */
export class RoomList extends DurableObject<Env> {
  async enter(artefact: string, name: string) {
    const kv = this.ctx.storage.kv;
    if (kv.get(name)) return true;
    // ponytail: rooms never say when they empty, so at the cap ask each one and forget the empty ones.
    // That is at most 20 calls, and only when an artefact is that busy.
    const open = [...kv.list<number>()].map(([k]) => k);
    if (open.length >= RULES.roomsPerArtefact)
      for (const n of open) if ((await roomOf(artefact, n).count()) === 0) kv.delete(n);
    if ([...kv.list()].length >= RULES.roomsPerArtefact) return false;
    kv.put(name, Date.now());
    return true;
  }

  async closeAll(artefact: string) {
    const kv = this.ctx.storage.kv;
    for (const [n] of kv.list()) await roomOf(artefact, n).closeAll('This artefact is gone.');
    this.ctx.storage.deleteAll();
  }
}
