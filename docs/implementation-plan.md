# Implementation plan — website

Website first. The Android and iOS apps start only after Phase 3 is done.

Each phase ends with its checks passing. Tick a box when a task is done and committed.

## Stack

| Part | Choice | Why |
|---|---|---|
| Main site | Astro, server output, on Cloudflare Workers (`@astrojs/cloudflare`) | Server pages are good for SEO on artefact pages. |
| Database | Cloudflare D1 (SQLite) | Free plan, close to the Worker. |
| Files | Cloudflare R2 | Stores each artefact's code. Free up to 10 GB. |
| Sandbox | A second, tiny Worker on `<name>-usercontent.com` | Keeps user code away from the main site's cookies. |
| Sign-in | Better Auth with D1 (Google, GitHub, magic link) | Runs on Workers. No password storage. |
| Email | Resend (picked in Phase 1) | Sends the sign-in links. Needs a verified domain, so email sign-in waits for the real name. |
| Bot check | Cloudflare Turnstile | Free. Publish and sign-in forms. |
| Markdown | `marked` + `sanitize-html` on the server | Turns Markdown into safe HTML. |
| Tests | Vitest (logic), Playwright (key journeys and the sandbox test) | |

Use the newest stable versions at setup time and write them in `AGENTS.md`.

Two domains are needed: the main one (`<name>.com`) and the sandbox one
(`<name>-usercontent.com`). Until the name is chosen, use the free `*.workers.dev` addresses.
They are different origins, so the safety rule still holds.

## Folder layout

```
/                   Astro main site
  src/pages/        routes (below)
  src/components/   Plate, WallLabel, Button, Segmented, Chip, Field, ...
  src/lib/          db.ts, auth.ts, rules.ts (all tunable numbers), markdown.ts
  src/styles/       tokens.css (from DESIGN.md), base.css
  migrations/       D1 SQL migrations, numbered
sandbox/            the usercontent Worker (its own wrangler config)
tests/              vitest + playwright
design/screens/     approved designs (reference only)
docs/               these documents
```

## Data model (D1)

```sql
-- users, sessions, accounts, verifications: Better Auth's schema (migrations/0002_auth.sql).
-- Their columns are camelCase. users.name is the display name; users.role is 'user'|'admin'.

CREATE TABLE artefacts (
  id          TEXT PRIMARY KEY,           -- random id, used in URLs
  number      INTEGER NOT NULL UNIQUE,    -- No. 0412, never reused
  owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL, -- account deletion sets deleted_at first
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('tool','game','chart','learning','notes')),
  made_with   TEXT NOT NULL CHECK (made_with IN ('claude','chatgpt','gemini','other')),
  format      TEXT NOT NULL CHECK (format IN ('html','markdown')),
  r2_key      TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  vote_count  INTEGER NOT NULL DEFAULT 0, -- kept in step with votes
  hidden      INTEGER NOT NULL DEFAULT 0,
  deleted_at  INTEGER,                    -- tombstone so saves can show "removed"
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX artefacts_newest ON artefacts(created_at DESC) WHERE hidden = 0 AND deleted_at IS NULL;
CREATE INDEX artefacts_top    ON artefacts(vote_count DESC, created_at DESC) WHERE hidden = 0 AND deleted_at IS NULL;

CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL); -- 'artefact_number'

CREATE TABLE votes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, artefact_id)
);

CREATE TABLE saves (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id),  -- no cascade: keep the "removed" tile
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  PRIMARY KEY (user_id, artefact_id)
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,  -- one level only
  body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('artefact','comment')),
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','hidden','dismissed')),
  created_at INTEGER NOT NULL,
  UNIQUE (target_type, target_id, user_id)
);

CREATE TABLE admin_log (
  id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, action TEXT NOT NULL,
  target_type TEXT NOT NULL, target_id TEXT NOT NULL, created_at INTEGER NOT NULL
);
```

R2 layout: `a/<id>/page.html` is what the sandbox runs (Markdown already turned into safe HTML).
Markdown also keeps its source at `a/<id>/source.md` for "See the code".

Daily limits (publish, comment) are counted from these tables with `created_at > now - 24h`.
No extra table needed.

## Routes (main site)

| Route | Page or action |
|---|---|
| `/` | Browse. Query: `sort=new|top`, `kind`, `ai`, `page`. |
| `/a/[id]` | Artefact page (frame, label, actions, comments). |
| `/a/[id]/full` | Full screen frame. |
| `/a/[id]/code` | Source as plain text. |
| `/publish` | Publish form. `/publish?edit=[id]` to edit. |
| `/dashboard` | Saved and Published by me. |
| `/u/[userId]` | Maker profile. |
| `/signin` | Sign in, and "check your email". |
| `/settings` | Display name, delete account. |
| `/admin/reports` | Admin only. |
| `/rules`, `/privacy`, `/safety` | Plain pages. |
| `/api/auth/*` | Better Auth. |
| `POST /theme` | Saves the theme cookie. Works signed out. |
| `POST /signin`, `POST /signout` | Sign-in form (social or email link), sign out. |
| `POST /publish`, `POST /publish?edit=[id]` | Publish and edit. Plain form posts, work without JavaScript. |
| `POST /a/[id]/save`, `POST /a/[id]/delete` | Save toggle (`saved=1|0`), maker delete. |
| `POST /api/preview` | Markdown preview for Publish. Returns JSON, never an HTML page. |
| `POST /a/[id]/vote` | Vote toggle (`voted=1|0`). Vote and save swap in place with a little JS. |
| `POST /a/[id]` | Comment, reply (`replyTo`), delete own comment (`action=delete-comment`). |
| `/report?type=artefact|comment&id=` | Report page, shaped like the dialog design. |
| `/admin/reports`, `POST` same page | Admin: Hide, Dismiss, Show again. Logged in `admin_log`. |

Sandbox Worker: `GET /<id>/<updated_at>` → reads `a/<id>/page.html`, sends HTML with the CSP from
`docs/business-rules.md` §5. The `updated_at` part busts caches after an edit.
It sends no cookies and sets `Cache-Control: public, max-age=31536000, immutable`.
Files hidden by an admin carry R2 metadata `hidden=1` and get a 404.
It also sends `frame-ancestors <main site>` and refuses top-level visits (`Sec-Fetch-Dest: document`).
`GET /_preview` is the Publish preview: the main site posts the unsaved code to it.
`GET /_test` is the page the Playwright safety test frames.

## Phase 0 — set up (no features)

- [x] Sign in to the **Shelf Cloudflare account** (separate from other projects): `npx wrangler login`, then
      `npx wrangler whoami` to confirm. Turn on R2 in the dashboard (it may ask for a card).
- [x] Create the Astro project with the Cloudflare adapter; TypeScript strict.
- [x] Create D1 database, R2 bucket, and the `sandbox/` Worker. Bind them in wrangler configs.
- [x] `tokens.css` from `DESIGN.md` (light + dark), self-hosted Schibsted Grotesk.
- [x] Base layout: header, footer, skip link, theme from device.
- [x] Migration 0001 with the tables above.
- [x] Add dev, test and deploy commands to `AGENTS.md`.
- [x] Deploy both Workers to `workers.dev` and see "Hello" on each.

**Check:** `npm run dev` serves the main site and the sandbox locally; both deploy; a test page
on the main site embeds the sandbox frame and the frame **cannot** read `parent.document`
(Playwright test, kept forever).

## Phase 1 — core

- [x] Sign in: Google, GitHub, email link (Better Auth). Sign-in page + "check your email".
      (Built. Each method shows only when its keys are set. See AGENTS.md "Keys".)
- [x] `rules.ts`: every **(tunable)** number from business rules.
- [x] Publish: paste or upload, type detection, fields, tick box, Turnstile, size and daily limits,
      next number, store in R2, row in D1. Preview uses the sandbox frame.
- [x] Markdown to safe HTML on the server.
- [x] Sandbox serving with the full CSP.
- [x] Artefact page: frame, wall label, safe-box note, Full screen, See the code, Copy link.
- [x] Browse: Newest and Top voted, kind and AI filters, Show more.
- [x] Save toggle; Dashboard (Saved + Published by me), sort options, removed tile.
- [x] Edit and delete for makers.
- [x] Maker profile page.

**Check:**
- Publish HTML and Markdown; both run in the frame.
- Malicious test artefact (reads cookies, `parent.document`, `fetch`, posts a form, opens a
  pop-up): every attempt fails.
- 6th publish in 24 hours is refused with the right message. 1.1 MB file is refused.
- Save, then the maker edits: dashboard shows "Updated". Maker deletes: removed tile appears.
- Signed out: browse and use work; Save goes to sign in and back.

## Phase 2 — community

- [x] Votes (toggle, not on own work, count kept in step).
- [x] Comments with one level of replies, delete own, daily limit, "Maker" tag.
- [x] Report dialog for artefacts and comments; one report per user per item.
- [x] Auto-hide at 5 reporters.
- [x] Admin reports page: Hide, Dismiss, Show again; admin log.
- [x] Hidden items leave Browse, profile and search; dashboards show removed tile.

**Check:** vote twice → count goes up once; 31st comment in 24 hours refused; 5 reporters →
hidden; admin Show again → back in Browse.

## Phase 3 — finish and launch

- [x] Every empty and error state from `Web-States.dc.html`. Change the daily-limit text to the
      rolling 24-hour rule ("You can publish again at 14:20").
      ("Artefact crashed" is not built: the main site can't see errors inside the frame without
      adding a script to the maker's page. Decide later if it is worth it.)
- [x] Dark theme check on every page (axe contrast in dark, `tests/a11y.spec.ts`).
- [x] Settings: display name, delete account. (Theme moved to the header, 2026-12-27.)
- [x] Rules, privacy and safety pages.
- [x] SEO: titles, descriptions, share tags, sitemap, `robots.txt` (sandbox domain: `Disallow: /`).
- [ ] Analytics without personal data. (Code done: Cloudflare Web Analytics loads when
      `CF_ANALYTICS_TOKEN` is set. The site token must be made in the dashboard.)
- [ ] Accessibility pass (keyboard only, screen reader, contrast). (axe passes on every page in
      light and dark. A manual keyboard and screen reader pass is still to do.)
- [x] Lighthouse 90+ on Browse and an artefact page. (100 in all four, mobile and desktop, on a
      local production build. Check again on the real domain with a full Browse page.)
- [ ] Choose the name, buy both domains, move off `workers.dev`.
- [ ] Seed about 50 good artefacts before telling anyone.

**Check:** all journeys in Playwright pass on the real domains; Lighthouse and accessibility pass.

## Phase 4 — live rooms (play and work together)

Goal: people who open the same artefact at the same time can see each other's moves right
away. Examples: a two-player game, a shared whiteboard, a live poll. Shared data (§5b) already
covers taking turns. It can't push changes, and polling it would use up the free plan.

How it works:

- A **room** is one artefact plus a room name the artefact picks (for example a game code).
  Each room is one **Durable Object** (`Room`) on the main Worker. It holds the WebSockets with
  the hibernation API, so an empty or quiet room costs nothing.
- The room passes messages on and keeps nothing. When everyone leaves, it is gone. Anything
  worth keeping, the artefact saves with shared data.
- **The socket opens in the main site's page, never in the frame.** `src/scripts/bridge.ts`
  connects to `/api/a/[id]/room/[name]` and passes messages to and from the frame with
  `postMessage`, the same way storage, web data and AI work now. The frame keeps
  `connect-src 'none'`. Rules 1 and 2 are not changed.
- The runtime (`sandbox/runtime.ts`) adds one small API:
  `const room = await shelf.room.join(name)`, then `room.send(msg)`,
  `room.on('message', (msg, from) => …)`, `room.on('people', (list) => …)`, `room.leave()`.
  `from` and `list` hold display names and a per-room id, never emails or user ids.

Rules to add to `docs/business-rules.md` (new §5e) **(tunable)**:

- Anyone who can open the artefact can join and send. Signed-out people show as Guest 1, Guest 2
  (2026-12-27; before that they could only watch). Invite links: `/a/[id]?room=NAME`.
- Up to **8** people in a room. The 9th gets "This room is full."
- One message up to **4 KB**. Up to **10** messages a second per person. Over that, messages
  are dropped and the artefact gets an error.
- Up to **20** rooms open at once per artefact.
- Messages are not saved, so they can't be reported one by one. Report the artefact instead.
  When an admin hides the artefact, its rooms close.
- The artefact page says: "People in this room see what you send. Don't send private details."

Tasks:

- [x] Durable Object `Room` (SQLite-backed, the free-plan kind) with WebSocket hibernation, in
      `src/room.ts`. A second one, `RoomList` (one per artefact), counts open rooms and closes them.
      Both are exported from `src/worker.ts`, which `wrangler.jsonc` names as `main` (the adapter
      has no `workerEntryPoint` option). Bindings `ROOM`, `ROOMS`; migration tag `v1`.
- [x] Route `GET /api/a/[id]/room/[name]`: checks the artefact can be opened (`canOpen`),
      checks `Origin` is the main site, checks the room name (1 to 64 letters, digits, `-`, `_`),
      then hands the upgrade to the room with the viewer's display name and whether they may send.
      It runs in `src/worker.ts` before Astro, because Astro can't return a 101. Refusals the
      page should read are sockets that close at once with code 4000 and the reason.
- [x] Limits from `rules.ts`, checked inside the room (server side, rule 3).
- [x] Bridge and runtime: join, send, message, people, leave. Close the socket when the frame
      goes away. Reconnect once on a dropped connection, then tell the artefact.
- [x] Hiding or deleting an artefact closes its rooms. (A close started outside a socket event
      did not reach the browser in local workerd, so the room sends `{t:'closed'}` first and the
      bridge closes its end. Check on the live site that the close itself arrives too.)
- [x] Docs page `/rooms` in plain English, with a short block people can paste into their AI
      prompt so the artefact uses `shelf.room`.
- [x] Publish preview: rooms work only inside the preview, never shared with the live artefact.
- [x] Sample: Snakes and ladders with an online mode, `tests/fixtures/rooms/snakes-and-ladders.html`
      (`tests/rooms.spec.ts`). The host (first player in the room) starts, restarts and skips
      players who left. Each roll is sent; every device moves the token itself.
- [ ] Usage check on the live site (one hour, 2 people).

**Check:**
- Two browsers join the same room: a move in one shows in the other in under a second.
- Signed out: opens an invite link, lands in the room and plays as "Guest 1".
- 9th person refused; a 5 KB message refused; 11 messages in one second: the extra ones dropped.
- The frame still can't open a socket or `fetch` on its own (sandbox test stays green).
- A private artefact's room refuses anyone who isn't the owner.
- Hiding the artefact closes the room for everyone.
- Usage: one hour with 2 people playing stays well under 1% of the daily free requests.

Not in this phase: editing one document together without clashes (needs CRDTs such as Yjs on
top of rooms), voice and video, and finding strangers to play with (matchmaking). Add them only
if people ask.

## After the website

1. Android and iOS apps (Compose Multiplatform), which need designs first (the early ones were dropped).
   They need a public API, which the routes above already shape.
2. Then, if people use it: search and tags, React artefacts, AI artefacts with the viewer's own key.

## Risks to watch

| Risk | What we do |
|---|---|
| Empty gallery at launch | Seed 50 artefacts (Phase 3). |
| Spam and scams | Daily limits, Turnstile, auto-hide, admin page, `connect-src` and `form-action` blocked; web data and AI only through Shelf with limits. |
| Free plan limit (100k requests a day) | Cache Browse pages at the edge; sandbox files are immutable. Watch usage. |
| People expect AI artefacts to work | Say it on Publish before they paste. |
| Live rooms use up the free plan | Hibernating Durable Objects, per-person message limits, a cap on rooms per artefact (Phase 4). |
