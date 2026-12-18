// The main Worker: Astro, plus live rooms (src/room.ts). Rooms go first because Astro can't return
// a WebSocket upgrade, and the Durable Object classes must be exported from here.
import astro from '@astrojs/cloudflare/entrypoints/server';
import { ROOM_PATH, roomRequest } from './room';

export { Room, RoomList } from './room';

export default {
  fetch(req, env, ctx) {
    const m = ROOM_PATH.exec(new URL(req.url).pathname);
    return m ? roomRequest(req, m[1], m[2]) : astro.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
