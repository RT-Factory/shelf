# Contributing

Thanks for helping. Read `AGENTS.md` first. It has the rules that must not break.

## Before you start

- For anything bigger than a small fix, open an issue first, so we can agree on it.
- Make the smallest change that does the job. Don't refactor code you didn't need to touch.

## Rules that matter most

1. **User code never runs on the main site.** Don't add `allow-same-origin`,
   `allow-top-navigation` or `allow-popups` to the artefact iframe.
2. **The sandbox domain has no cookies and no login.**
3. **Check every rule on the server.** Browser checks only make it faster. The rules are in
   `docs/business-rules.md`.
4. **Plain English** in all UI text: short sentences, no jargon.
5. **Accessibility:** WCAG 2.2 AA, 44px touch targets, visible focus, real buttons and links,
   a label on every field.
6. **Never invent numbers, users or quotes** on public pages.

## Pull requests

1. Fork the repo and make a branch.
2. Set it up as in `README.md`.
3. Run `npm test` and `npm run build`. Both must pass.
4. Add a test for new behaviour.
5. If you change a rule, the stack or a command, update `AGENTS.md` and the matching document
   in the same pull request.
6. In the description, say what you changed, how you checked it, and what you didn't check.

Only the maintainer deploys. Never commit secrets. Local keys go in `.dev.vars`, which git
ignores.

## Security problems

Don't open a public issue for a security problem, especially anything that lets user code
reach the main site. Use GitHub's "Report a vulnerability" button on the Security tab.

## License

By contributing, you agree your work is released under the MIT License (`LICENSE`).
