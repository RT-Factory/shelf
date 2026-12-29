# AGENTS.md — Shelf

Single source of truth for this repo, shared by every agent. `CLAUDE.md` imports this file.
If code and this file disagree, the code wins: fix this file in the same change.

"Shelf" is a working name. The real name is not chosen yet.

## What this is

A public website where people publish small things they made with AI (Claude, ChatGPT, Gemini,
others), browse what others made, use them, vote, comment, and add them to their own dashboard.

**Scope now: website only.** The Android and iOS apps come after the website is live. Nothing
is designed or built for them yet. Early designs were dropped; they are in git history at `976feae`.

## Documents

Read this file for every task. Open a document when its subject is in scope.

| Document | What it covers |
|---|---|
| `PRODUCT.md` | Who it is for, what it does, what we must not claim. |
| `DESIGN.md` | Look and feel: colours, type, spacing, components, screen list. |
| `docs/business-rules.md` | Every rule: accounts, publishing, limits, votes, comments, reports, admin. |
| `docs/implementation-plan.md` | Stack, data model, routes, phases, tasks and how to check each one. |
| `design/screens/` | The approved screen designs (canvas files). |

## Status

- 2026-12-09: plan, designs and documents done.
- 2026-12-09: Phase 0 done. Live: https://shelf.shelf-site.workers.dev (main) and
  https://shelf-usercontent.shelf-site.workers.dev (sandbox).
- 2026-12-09: Phase 1 built, tested locally and deployed. Live sign-in: GitHub only (Google and
  email not set up yet). Migration 0002 applied to the live database.
- 2026-12-09: Phase 2 built, tested locally and deployed.
- 2026-12-09: Phase 3 code done, tested and deployed. Open: analytics token, manual
  keyboard and screen reader pass, the name and domains, seeding artefacts.
- 2026-12-15: Claude-artefact parity built and tested locally: frame powers, SVG,
  Mermaid, React, unlisted/private, copies, links, per-viewer and shared data, web data, AI,
  several files.
- 2026-12-15: Parity deployed. Migrations 0003–0007 applied to the live database. Live tests pass.
- 2026-12-16: Open source and public: https://github.com/RT-Factory/shelf (MIT). Secret scanning,
  push protection, private vulnerability reporting, Dependabot and CodeQL are on. `main` takes
  changes only through pull requests, with signed commits and CI (`test`) and CodeQL passing.
  Commit as `36132406+bmis0001@users.noreply.github.com`, never a personal email.

- 2026-12-16: Signed frame links live (`FRAME_SECRET` set in both Workers). Daily deploy added:
  `.github/workflows/deploy.yml` puts `main` live at 21:30 UTC when it changed (tests, D1
  migrations, sandbox, main site, live tests). Needs `CLOUDFLARE_API_TOKEN` in the GitHub
  environment `production` (only `main` can use it). "Run workflow" deploys now.

- 2026-12-17: Releases with release-please replace the daily deploy. `feat:`/`fix:` commits on
  `main` keep a release PR open (next version, `CHANGELOG.md`). Squash-merging it tags `vX.Y.Z`,
  makes the GitHub release and deploys (`release.yml` calls `deploy.yml`). No new commits, no release.
  Before 1.0, `feat` and `fix` raise the patch number and breaking changes raise the minor number.
  Needs the repo secret `RELEASE_PLEASE_TOKEN` (fine-grained, this repo: Contents, Issues, Pull
  requests read/write) so checks run on the release PR. Renew it before it expires.
  The token can't sign, so the release PR's commit is unsigned and `main` blocks it. Before
  merging, sign it again on the release branch (`git commit --amend --no-edit -S`, then
  `git push --force-with-lease`). Do it again after anything else merges, because release-please
  rewrites the commit. v0.0.1 is tagged `shelf-v0.0.1` (releases are immutable, so it
  can't be renamed) and also `v0.0.1`. Later tags are plain `vX.Y.Z`. `last-release-sha` in
  `release-please-config.json` points at v0.0.1 so release-please doesn't count older commits again.
- 2026-12-17: Screen audit (Impeccable, 17/20) fixes and true full screen in PR #17 (released in 0.0.3):
  two-row phone header, prose under 80 characters, dashboard section links show where you are,
  Turnstile shows only when it needs a click, Full screen uses the browser's full screen (falls
  back to `/a/[id]/full`).
- 2026-12-18: Phase 4 (live rooms) built and tested locally (`src/room.ts`, `src/worker.ts`,
  business rules §5e, `/rooms`).
- 2026-12-26: Phase 4 deployed in v0.0.4, with the Durable Object migration (`v1`). The live tests
  skip rooms (they need the dev sign-in). Open: the usage check (one hour, 2 people).
- 2026-12-27: Themes Sepia, Ocean, Midnight and High contrast (`src/lib/theme.ts`, `tokens.css`), a
  theme picker for everyone, and the version (from `package.json`) in the footer.
- 2026-12-27: Theme picker moved to an icon in the header (changes at once; gone from the footer and
  Settings). Invite links for live rooms (`/a/<id>?room=NAME`, `shelf.room.invited()`, `room.link`),
  and signed-out guests can play. Deployed in v0.0.7.
- 2026-12-28: Live Snakes and ladders artefact updated from the fixture (online play, dropdown arrow
  fix). Checked live with two signed-out browsers joining by invite link. Not tried on real phones.
- 2026-12-29: v0.0.8 deployed: two-colour circles in the theme menu, which is now a `<details>` menu.
  Live artefacts, same code as the fixtures: Ludo (`tests/fixtures/rooms/ludo.html`), Night sky planner
  (`tests/fixtures/planner.html`) and Snakes and ladders with special snakes. Merging a fixture does not
  change the live artefact: upload the file again on its Edit page. Not tried: Safari, Firefox, real
  phones, or online play of the new versions on the live site.
- 2026-12-30: Night sky planner is now called Kanban For Me and has a new look (`tests/fixtures/planner.html`): a mountain landscape with
  four times of day, a hiker who climbs as habits are done, glass panels, and a word for the year. Saved data
  and backups still load. Not live yet: upload the file and change the title on the artefact's Edit page.

Update this list when a phase starts or ends.

## Rules that must not break

1. **User code never runs on the main site.** Artefacts are served only from the second domain
   (`<name>-usercontent.com`), inside `<iframe sandbox="allow-scripts allow-forms">` (plus `allow-downloads` and camera,
   microphone, location, clipboard and full screen on the artefact page; flags live in `src/lib/frame.ts`).
   Never add `allow-same-origin`, `allow-top-navigation` or `allow-popups` to that iframe.
   Never serve user files from the main domain, not even for a preview.
2. **The sandbox domain has no cookies and no login.** It only reads files from R2.
3. **Business rules live in `docs/business-rules.md`.** Code that enforces a rule (limits,
   sizes, who can do what) checks it on the server. The browser check is only for speed.
4. **Never invent numbers, users or quotes** on public pages. Sample content is for designs only.
5. **Plain English** in all UI text: short sentences, no jargon. Many users read English as a
   second language.
6. **Accessibility is required:** WCAG 2.2 AA, 44px touch targets, visible focus, real buttons
   and links, labels on every field.
7. **Stay on the Cloudflare free plan** until usage says otherwise (100k Worker requests a day).
8. **Shelf has its own Cloudflare account**, separate from the maintainer's other projects. The
   free limit is per account, so sharing would eat their limits. Before any `wrangler` command,
   run `npx wrangler whoami` and confirm it is the Shelf account. Never deploy Shelf to another account.

## Working rules

- Make the smallest change that meets the task. Do not refactor unrelated code.
- Say what you changed, how you checked it, and what you did not check.
- Commit messages and PR titles use Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`,
  `ci:`; `!` for breaking). Squash-merge, so the PR title becomes the commit and the changelog line.
- Commit each finished piece on a branch. Do not push unless asked. `main` only changes through a
  pull request.
- Update this file and the matching document in the same change when a rule, the stack or a
  phase status changes.

## Versions (set 2026-12-09)

Node 26, Astro 7.4, @astrojs/cloudflare 14.4, Wrangler 4.172, Playwright 1.65.
TypeScript stays on 6.x: `astro check` does not support TypeScript 7 yet.

## Setup

`npm install`, `cp .dev.vars.example .dev.vars` (then put a random `BETTER_AUTH_SECRET` in it),
`npm run db:migrate`.

## Keys

Local values go in `.dev.vars` (never committed). Production: `npx wrangler secret put NAME`.

| Name | Needed for | Without it |
|---|---|---|
| `BETTER_AUTH_SECRET` | Sign-in | Sign-in breaks. |
| `FRAME_SECRET` | Signed frame links (`sandbox/sign.ts`). Production: one random value, set in **both** Workers (`wrangler secret put FRAME_SECRET` and the same with `-c sandbox/wrangler.jsonc`). Dev uses a fixed value. | Every artefact frame shows "gone". |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | Bot check on publish and email sign-in. Widget "Shelf", set 2026-12-09: site key in `wrangler.jsonc`, secret set in production. Add the real domain to the widget when it exists. | Publishing is refused (fails closed). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Button hidden. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub sign-in | Button hidden. |
| `AI` binding (`wrangler.jsonc`) | Artefacts that ask an AI (Workers AI). `AI_FAKE=1` in `.dev.vars` fakes it locally. | "AI is not set up on this site." |
| `CF_ANALYTICS_TOKEN` | Cloudflare Web Analytics (public token, put it in `wrangler.jsonc` vars) | No analytics. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email links in production | Email form hidden. Dev shows the link on the page. |

OAuth callback URLs: `<site>/api/auth/callback/google` and `<site>/api/auth/callback/github`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Main site on http://localhost:4321 |
| `npm run dev:sandbox` | Sandbox Worker on http://localhost:8788 |
| `npm run db:migrate` | Apply `migrations/` to the local D1 |
| `npm test` | Vitest (`src/**/*.test.ts`), then Playwright. Playwright starts both dev servers itself. |
| `npm run test:unit` | Vitest only. |
| `npm run test:live` | The same tests against the deployed Workers. Run after every deploy. |
| `npm run build` | Types, `astro check`, build |
| `npm run deploy` / `npm run deploy:sandbox` | Deploy by hand. Run `npx wrangler whoami` first (rule 8). Deploy the sandbox first when both change. Normally a release does this. |

Notes:
- Shelf account: `2e1e20aea7bac7d9fdbfd29a0d52cc9d`, workers.dev subdomain `shelf-site`. Both
  `wrangler.jsonc` files pin `account_id`, so a deploy to the wrong account fails.
- D1 migrations on the live database: `npx wrangler d1 migrations apply shelf-db --remote`.
- `astro dev` runs in the background when it detects a coding agent. Stop it with
  `npx astro dev stop`. Playwright uses `astro dev --ignore-lock` to keep it in the foreground.
- No Astro sessions and no Images binding (`astro.config.mjs`). Sign-in sessions go in D1.
- With `AI_FAKE=1` in `.dev.vars`, dev runs fully local (no Cloudflare login). With `AI_FAKE=0`,
  dev connects to Cloudflare for Workers AI and needs `wrangler login` (`astro.config.mjs`).
- Make someone admin: `npx wrangler d1 execute shelf-db --remote --command "UPDATE users SET role='admin' WHERE email='…'"`.
  The role shows after their next sign-in (session cookie cache is 5 minutes).
- `migrations/0002_auth.sql` replaced the stand-in `users` table with Better Auth's tables.
- Forms post to Astro pages and work without JavaScript. Astro's origin check blocks cross-site posts.
- The Publish preview runs on the sandbox (`/_preview`) via `postMessage`; the main site never
  serves user code as a page, not even for a preview.
