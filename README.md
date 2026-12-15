# Shelf (working name)

A website where people share small things they made with AI (Claude, ChatGPT, Gemini and
others). Browse what others made, use it, vote, comment, and keep the ones you like on your
own dashboard.

Live: https://shelf.shelf-site.workers.dev

Website first. Android and iOS apps come later.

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
