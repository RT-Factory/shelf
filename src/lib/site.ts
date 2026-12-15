import { env } from 'cloudflare:workers';

// Local dev runs the main site on :4321 and the sandbox Worker on :8788 (`npm run dev:sandbox`).
export const SITE_URL = import.meta.env.DEV ? 'http://localhost:4321' : env.SITE_URL;
export const SANDBOX_ORIGIN = import.meta.env.DEV ? 'http://localhost:8788' : env.SANDBOX_ORIGIN;

/** Frame URL for an artefact. updated_at busts the year-long cache after an edit.
 *  The trailing slash makes relative links (style.css) land on /<id>/<v>/style.css (§3, several files). */
export const frameUrl = (a: { id: string; updated_at: number }) => `${SANDBOX_ORIGIN}/${a.id}/${a.updated_at}/`;

/** Only same-site paths, so ?next= can't send people to another site. */
export const safeNext = (next: string | null | undefined) =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
