# AGENTS.md — Shelf

Single source of truth for this repo, shared by every agent. `CLAUDE.md` imports this file.
If code and this file disagree, the code wins: fix this file in the same change.

"Shelf" is a working name. The real name is not chosen yet.

## What this is

A public website where people publish small things they made with AI (Claude, ChatGPT, Gemini,
others), browse what others made, use them, vote, comment, and add them to their own dashboard.

**Scope now: website only.** The Android and iOS apps come after the website is live. Their
screens are designed (`design/screens/App-*.dc.html`) but nothing is built for them yet.

## Documents

Read this file for every task. Open a document when its subject is in scope.

| Document | What it covers |
|---|---|
| `PRODUCT.md` | Who it is for, what it does, what we must not claim. |
| `DESIGN.md` | Look and feel: colours, type, spacing, components, screen list. |
| `docs/business-rules.md` | Every rule: accounts, publishing, limits, votes, comments, reports, admin. |
| `docs/implementation-plan.md` | Stack, data model, routes, phases, tasks and how to check each one. |
| `design/screens/` | The approved screen designs (canvas files). Live canvas: https://claude.ai/artifact/K8La6hSt8qHhmxA5ZD46Wx |

## Status

- 2026-12-09: plan, designs and documents done. No code yet.
- Next step: Phase 0 in `docs/implementation-plan.md` (set up the project).

Update this list when a phase starts or ends.

## Rules that must not break

1. **User code never runs on the main site.** Artefacts are served only from the second domain
   (`<name>-usercontent.com`), inside `<iframe sandbox="allow-scripts allow-forms">`.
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
8. **Shelf has its own Cloudflare account**, separate from the maintainer's other projects. The free limit is per account,
   so sharing would eat their limits. Before any `wrangler` command, run `npx wrangler whoami`
   and confirm it is the Shelf account. Never deploy Shelf to another account.

## Working rules

- Make the smallest change that meets the task. Do not refactor unrelated code.
- Say what you changed, how you checked it, and what you did not check.
- Commit each finished piece on the current branch. Do not push unless asked.
- Update this file and the matching document in the same change when a rule, the stack or a
  phase status changes.

## Commands

None yet. Phase 0 adds them here (dev server, tests, deploy).
