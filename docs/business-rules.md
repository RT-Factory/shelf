# Business rules

Every rule the product follows. The server enforces each one; the browser may also check it to
give faster feedback. When a rule changes, change it here and in code in the same commit.

Numbers marked **(tunable)** live in one config file so they can change without a code hunt.

## 1. Words we use

| Word | Meaning |
|---|---|
| Artefact | One published thing: an HTML page or a Markdown document. |
| Maker | The person who published it. |
| Dashboard | A user's private page with **Saved** and **Published by me**. |
| Save / Add to dashboard | Put someone's artefact on your dashboard. |
| Hide | Admin action. Takes an artefact or comment off the site. Can be undone. |
| Delete | Maker action. Removes their own artefact for good. |
| Number | The artefact's public number, like "No. 0412". |

## 2. Accounts

- Anyone can browse and use artefacts **without an account**.
- An account is needed to publish, vote, comment, report and save.
- Sign-in methods: **Google, GitHub, email link**. No passwords.
- Email links work for **15 minutes** and only once. **(tunable)**
- One account per email. If someone signs in with Google and later with an email link for the
  same verified email, it is the same account.
- Display name comes from the sign-in provider. The user can change it.
  Display name: 2–40 characters. **(tunable)**
- Email addresses are **never shown** to other users.
- A user can delete their account. Their artefacts and comments are deleted with it.
  Votes they gave are removed. Saves on other people's dashboards then show "removed".
- Roles: `user` and `admin`. Admins are set by hand in the database. There is no admin sign-up.

## 3. Publishing

- Only signed-in users can publish.
- Allowed content: **HTML**, **Markdown**, **SVG**, **Mermaid** or **React**. Pasted, or uploaded
  as `.html`, `.htm`, `.md`, `.svg`, `.mmd`, `.jsx` or `.tsx`. SVG and Mermaid are wrapped in an HTML page on the
  server; Mermaid draws with the Mermaid library from jsDelivr.
- React is one file whose `export default` is a component, like Claude makes. It is compiled in
  the viewer's browser (Babel), with React 18 and other packages from esm.sh and Tailwind from its
  CDN. `@/components/ui/` has stand-ins for card, button, input, textarea, label, badge, alert,
  separator and progress. Anything else under `@/` gets a plain "Shelf does not have these yet".
- Size: up to **1 MB** of text. **(tunable)**
- **Several files:** an HTML artefact can bring its own files (styles, scripts, pictures, fonts,
  sound, video, data, more pages). The main page is `index.html`, or the only `.html` file. Up to
  **50** files and **5 MB** all together. **(tunable)** Plain names only, no folders. The file types
  are in `src/lib/rules.ts` (`ASSET_TYPES`). They are served next to the page, so `style.css` just
  works. Editing with new files replaces the old ones; editing without files keeps them. A copy
  gets the original's files. "See the code" shows the main page and lists the other files.
- The page detects the type: the file extension wins. Else `<!doctype` or `<html` at the start is
  HTML, `<svg` is SVG, `export default` plus an import from `react` is React, a first line like `flowchart LR` or `sequenceDiagram` is Mermaid, and
  everything else is Markdown. The user can change it.
- Required fields:
  - Title: 3–60 characters. **(tunable)**
  - What does it do: 10–280 characters. **(tunable)**
  - Made with: Claude, ChatGPT, Gemini, or Other.
  - Kind: Tool, Game, Chart, Learning, or Notes.
  - Tick box: "I made this, and it has no passwords, keys or private details in it. I agree to
    the rules."
- A bot check (Cloudflare Turnstile) runs on publish.
- **Daily limit: 5 publishes in any 24 hours** per user. **(tunable)** Edits do not count.
  The limit message says when they can publish again.
- On publish, the artefact gets the **next number**. Numbers start at 1, show as 4 digits
  ("No. 0001"), are never reused, and never change.
- **Who can see it** (the maker picks, and can change it when editing):
  - **Public** (default): in the gallery, on the maker's profile, in the sitemap.
  - **Only people with the link** (unlisted): opens by link, never listed, not indexed.
  - **Only me** (private): only the maker can open it. Others get "This artefact is gone",
    and saves of it show a removed tile ("Its maker made it private"). It can't be reported.
  - ponytail: the sandbox does not check this. A private artefact's frame address is only
    shown to its maker, and its id is 72 random bits.
- It goes live straight away. There is no review before it goes live.

## 4. Editing and deleting (makers)

- Only the maker can edit or delete their artefact.
- The maker can change: code, title, description, made with, kind.
- An edit keeps the same number, link, votes, comments and saves. "Updated" date changes.
- Everyone sees the newest version. There is no version history in version 1.
- Saved copies on dashboards show "Updated 2 days ago" for **7 days** after an edit. **(tunable)**
- Delete asks "Delete Tip Split? This can't be undone." Then:
  - The file is removed from storage.
  - The artefact page shows "This artefact is gone".
  - Dashboards that saved it show a removed tile with a Remove button.
  - Its votes, comments and reports are deleted.

## 4a. Make a copy

- Any signed-in user can copy an artefact they can open (public, unlisted, or their own private one).
- "Make a copy" opens Publish with the code, description, kind and Made with filled in, and the
  title "Copy of …". It is a normal publish: daily limit, bot check, tick box ("I changed this copy
  myself…"). The copy gets its own number.
- The copy's page says "Based on <original> by <maker>" while the original is live and not private.

## 5. Running artefacts (safety)

- Artefacts run **only** on the second domain, inside the locked frame. See `AGENTS.md` rule 1.
- The frame allows scripts and forms. It does **not** allow: reading the main site, opening
  pop-ups, or moving the main page.
- **Shelf runtime:** the sandbox puts a small script (`sandbox/runtime.ts`) at the top of every
  artefact page. It talks to the main site only by `postMessage`. The main site
  (`src/scripts/bridge.ts`) answers only frames on the artefact page, full screen and the Publish
  preview, and only about that frame's own artefact. Tiles get no answers.
- **Links:** a link or `window.open` to another website asks "You're leaving Shelf" with the full
  address. "Open it" opens a new tab (no opener, no referrer). `window.open` only asks after a click
  or key press. Links inside the page still work.
- On the artefact page and full screen, the frame may also save files to the device, copy to
  the clipboard, go full screen, and ask for the camera, microphone and location. The browser
  asks the viewer first. Gallery and dashboard tiles get none of these.
- The sandbox domain sends a strict Content Security Policy:
  - Scripts, styles, images and fonts may load from `https:` and inline. (So artefacts can use
    common libraries from a CDN.)
  - `connect-src 'none'`: the artefact can't call any server itself. Reading web data and
    asking an AI go through Shelf instead (§5c, §5d).
  - Known gap: images and scripts may load from any `https:` address, so a bad artefact can
    still leak what someone types inside a picture address. Hence "never type a password into
    an artefact" on the safety page.
  - `form-action 'none'`: forms cannot send data anywhere. This blocks fake login forms.
- Markdown is turned into HTML on the server, with all scripts removed, and served from the
  sandbox domain the same way.
- **Signed frame links:** the sandbox only serves an artefact through a link the main site signed
  (`sandbox/sign.ts`), for the artefact's current version. Every edit, including a change of who
  can see it, makes a new version, so links seen before stop working. This keeps private and
  unlisted artefacts private on the sandbox domain, which has no login.
- "Full screen" puts the artefact's frame into the browser's full screen (the page asks, not the
  artefact). Where the browser can't (iPhone) or without JavaScript, it opens a full-window frame
  on the main site (`/a/[id]/full`), which has its own Full screen button. Still the same locked
  frame. Never the sandbox URL directly as a top page.
- "See the code" shows the source as plain text. It is never run on the main site.

## 5a. Remembering things (per viewer)

- `localStorage` and `sessionStorage` can't work in the locked frame, so the runtime puts
  stand-ins in their place. `sessionStorage` lasts until the page reloads.
- `localStorage` is saved for this viewer in this browser (the main site's own storage, key
  `shelf:ls:<id>`), and handed back when the artefact opens. Up to **256 KB** per artefact. **(tunable)**
- Claude-style `window.storage.get/set/delete/list(key, shared)` also works. With `shared` false it
  is this viewer's alone, in this browser: up to **1 MB** per artefact, keys up to **200**
  characters. **(tunable)**
- Each artefact sees only its own data. Gallery and dashboard tiles may read but not save.
- The Publish preview remembers only until the page closes.

## 5b. Shared data (everyone who opens it)

- `window.storage` with `shared` true keeps data on the server for that artefact. Everyone who can
  open the artefact can read it.
- Only signed-in users can save, change or delete shared data. Signed-out viewers get "Sign in to
  save shared data."
- Limits **(tunable)**: one value up to **64 KB**; all shared data of one artefact up to **1 MB**;
  **500** shared saves per user per day (UTC).
- The artefact page warns: "It shares what you save in it with everyone who opens it. Don't put
  private details in it." when the artefact has shared data.
- Deleting the artefact deletes its shared data. Deleting an account keeps what they saved in
  shared data, without their name.

## 5c. Reading from the web

- `fetch()` to another website goes through Shelf (`/api/fetch`). `connect-src` stays `'none'`.
- Only **GET**, only `https:`, only these sites (checked 2026-12-15: each answers without redirecting) (exact host names, list in `src/lib/webdata.ts`):
  api.open-meteo.com, geocoding-api.open-meteo.com, api.frankfurter.dev, api.coingecko.com,
  en.wikipedia.org, api.github.com, api.dictionaryapi.dev, pokeapi.co,
  openlibrary.org, api.sunrise-sunset.org, date.nager.at.
- No cookies or keys are sent. Redirects must stay on the list. Only text and JSON, up to **1 MB**,
  **10 s** to answer. Answers are cached for **5 minutes**. **(tunable)**
- Anything else gets "Shelf can't read from <site> yet." Sending (POST and so on) is refused.

## 5d. Asking an AI

- `window.claude.complete(prompt)` and `fetch()` to `https://api.anthropic.com/v1/messages`
  (with or without `stream`) go to Shelf (`/api/ai`). Shelf answers with **Workers AI**
  (`@cf/meta/llama-3.1-8b-instruct`), not Claude.
- The first time an artefact asks, the page says: "This artefact uses AI. The answers come from
  Llama 3.1 on Cloudflare, not from Claude or ChatGPT. They can be wrong." Never claim otherwise.
- Signed-in viewers only. Text only (no pictures or files).
- Limits **(tunable)**: **30** AI calls per viewer per day, **200** per artefact per day (UTC);
  up to **16,000** characters in, **1,024** tokens out. A refused call still counts.
- ponytail: the Workers AI free allowance (about 10k neurons a day) is shared by the whole site.
  When it runs out, viewers see "The AI is busy." Raise the plan or lower the limits if that happens.
- Local dev: `AI_FAKE=1` in `.dev.vars` answers "echo: <last message>" without calling Workers AI.

## 5e. Live rooms (play and work together)

- `shelf.room.join(name)` puts the viewer in a **room**: this artefact plus a name the artefact picks
  (1 to 64 letters, numbers, `-` or `_`). People in the same room see each other's messages straight
  away. The room keeps nothing. When everyone leaves, it is gone.
- The connection is held by Shelf's page, never by the frame. The frame keeps `connect-src 'none'`.
- Anyone who can open the artefact can join and send, signed in or not. Signed-out people are named
  "Guest 1", "Guest 2" and so on (the lowest number free in the room). Private artefacts: the
  maker only. Gallery tiles can't join.
- **Invite link:** `/a/<id>?room=<name>`. Once the artefact is in a room, the page shows "Copy invite
  link", and the artefact can show the same link (`room.link`). Whoever opens it gets the room name
  through `shelf.room.invited()`, so the artefact can join at once. Anyone with the link can come in.
- People are shown by display name and an id that is new in each room, never by email or user id.
- Limits **(tunable)**: up to **8** people in a room (the 9th gets "This room is full."); one
  message up to **4 KB**; up to **10** messages a second per person (more are dropped and the
  artefact gets an error); up to **20** rooms open at once per artefact.
- Messages are not saved, so they can't be reported one by one. Report the artefact instead.
  Hiding or deleting the artefact closes its rooms.
- The first time an artefact joins a room, the page says: "People in this room see what you send.
  Don't send private details."
- The Publish preview has rooms with only the maker in them, never shared with the live artefact.

## 6. Browsing

- **Newest:** newest first.
- **Top voted:** most votes first; ties go to the newer one.
- Filters: kind (All, Tools, Games, Charts, Learning, Notes) and made with (Any AI or one AI).
- 24 artefacts per page, then "Show more". **(tunable)**
- Hidden and deleted artefacts never appear anywhere.

## 7. Votes

- One vote per user per artefact. Pressing again removes the vote.
- Makers cannot vote for their own artefact. The button is not shown on their own work.
- Signed-out users who press Vote go to sign in, then come back.

## 8. Saving (dashboard)

- Any signed-in user can save any artefact that is not their own.
- Pressing again removes it. The button reads "Add to dashboard" or "On your dashboard".
- Saved artefacts always show their newest version.
- Removed or hidden artefacts stay on the dashboard as a removed tile until the user removes it.
- Dashboard sort: Last used (default), Recently added, A to Z.
- "Last used" updates when the user opens the artefact.
- No limit on saves in version 1.

## 9. Comments

- Signed-in users can comment. Plain text only, links are not clickable.
- Length: 1–1,000 characters. **(tunable)**
- One level of replies. A reply to a reply goes under the same top comment.
- Users can delete their own comments. There is no editing in version 1.
- Limit: **30 comments in any 24 hours** per user. **(tunable)**
- Newest comments first. The maker's comments show "Maker" next to the name.

## 10. Reports

- Signed-in users can report an artefact or a comment.
- Reasons: Spam or ads · Tries to trick people, like asking for passwords · Rude, hateful or
  harmful · Copied from someone else · It doesn't work · Something else.
- Optional note, up to 500 characters.
- One report per user per item. A second report replaces the first.
- The maker never sees who reported.
- **Auto-hide:** when **5 different users** report the same item, it is hidden at once and waits
  for an admin. **(tunable)**

## 11. Admin

- Admins see the Reports page: open reports grouped by item, with the main reason and count.
- Actions:
  - **Hide:** item leaves the site. The report moves to Done.
  - **Dismiss:** item stays. The report moves to Done.
  - **Show again:** undo a hide, from Done.
- Hidden artefacts: page shows "This artefact is gone"; dashboards show a removed tile.
- Every admin action is logged: who, what, when.
- Banning users comes later. For now an admin can hide all of a user's artefacts by hand.

## 12. Privacy

- We store: display name, email, avatar URL, sign-in provider, and what users publish, vote,
  save, comment and report.
- Analytics: page views and key actions only, no personal data. (Tool chosen in Phase 3.)
- Users can delete their account at any time (section 2).

## 13. Things version 1 does not do

Search, tags, version history, connected apps (email, calendar), following makers, notifications, user bans, and the Android and iOS apps.
