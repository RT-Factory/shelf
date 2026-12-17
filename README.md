# Shelf (working name)

**One place to share what you make with AI, and to build on what others make.**

You ask Claude, ChatGPT or Gemini for a tip calculator, a study planner or a small game, and it
makes one. Then it sits in a chat or behind a share link that only works in one company's app.
Shelf gives those things a home:

- **Share** an artefact from any AI. Paste the code or upload a file.
- **Find** what other people made. Open it and use it right away. No install, no account.
- **Keep** the ones you like on your own dashboard, so a link someone sent you once becomes a
  tool you use every week.
- **Talk about them.** Vote, comment, make your own copy and change it.

Live (early, not much on it yet): https://shelf.shelf-site.workers.dev

## Where it's going

Shelf is young. What works today: publishing, browsing, voting, comments, copies, a personal
dashboard and sign-in with GitHub. What we want to build next:

- **Canvases.** Bigger, free-form work, not just single pages.
- **Working together.** Make and change artefacts with other people, not only share them.
- **Android and iOS apps.** The screens are designed (`design/screens/`), nothing is built yet.
- **A real name.** "Shelf" is a placeholder. Ideas are welcome.

## Help build it

All kinds of help count, not only code:

- **Try it and tell us what's confusing.** Open an issue. Plain words are fine.
- **Publish something you made with AI.** Real artefacts show us what breaks.
- **Fix or build something.** Read `CONTRIBUTING.md`, then pick an open issue or open one to
  suggest an idea. Small, focused pull requests are easiest to review.
- **Check accessibility.** Keyboard and screen reader testing is still open.
- **Report security problems privately.** See `SECURITY.md`. Never in a public issue.

## How it works

- Astro on Cloudflare Workers, D1 (database), R2 (files), Better Auth (sign-in).
- Artefacts run on a second domain, inside a sandboxed iframe. User code never runs on the
  main site.

Details: `docs/implementation-plan.md`.

## Run it locally

You need Node 26 (`.nvmrc`).

```sh
npm install
cp .dev.vars.example .dev.vars   # then put a random BETTER_AUTH_SECRET in it
npm run db:migrate
npm run dev                      # main site: http://localhost:4321
npm run dev:sandbox              # sandbox:   http://localhost:8788 (second terminal)
```

You don't need a Cloudflare account. Everything runs locally. Sign-in with Google or GitHub
needs your own OAuth keys in `.dev.vars`. Without them, those buttons are hidden.

## Test

```sh
npm test         # unit tests, then Playwright (starts both servers itself)
npm run build    # type check and build
```

## Documents

| File | What it covers |
|---|---|
| `AGENTS.md` | Start here. Rules that must not break, commands, keys. |
| `PRODUCT.md` | Who it is for and what it does. |
| `DESIGN.md` | Colours, type, spacing, components. |
| `docs/business-rules.md` | Accounts, publishing, limits, votes, comments, reports. |
| `docs/implementation-plan.md` | Stack, data model, routes, phases. |

## Contributing

See `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md`. Security problems: `SECURITY.md`.

## License

MIT. See `LICENSE`.
