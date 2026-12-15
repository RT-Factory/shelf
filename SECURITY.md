# Security

Shelf runs code that strangers upload. Keeping that code away from the main site and from
people's accounts is the most important thing this project does.

## Report a problem

**Don't open a public issue.** Use the "Report a vulnerability" button on this repository's
Security tab. Only the maintainer sees the report.

Please include:
- what an attacker can do,
- the steps to make it happen,
- the artefact code or request you used, if any.

You'll get a reply within 7 days. Please give us time to fix it before you talk about it in
public.

## What counts

Most important:
- user code that runs on the main site, or reads its cookies or pages,
- an artefact that escapes its sandboxed frame (navigates the top page, opens pop-ups, reads
  another artefact's data),
- getting into someone else's account, or acting as them,
- getting past a server-side check: limits, private or unlisted artefacts, admin actions.

Not a security problem:
- an artefact that does something annoying inside its own frame,
- reports from automated scanners with no working attack.

## Supported versions

Only the live site and the `main` branch.
