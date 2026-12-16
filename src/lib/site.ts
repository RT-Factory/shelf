import { env } from 'cloudflare:workers';
import { frameToken } from '../../sandbox/sign';

// Local dev runs the main site on :4321 and the sandbox Worker on :8788 (`npm run dev:sandbox`).
export const SITE_URL = import.meta.env.DEV ? 'http://localhost:4321' : env.SITE_URL;
export const SANDBOX_ORIGIN = import.meta.env.DEV ? 'http://localhost:8788' : env.SANDBOX_ORIGIN;

/** Shared with the sandbox Worker (`npm run dev:sandbox` passes the same dev value). */
export const FRAME_SECRET = import.meta.env.DEV ? 'dev-only-frame-secret' : env.FRAME_SECRET;

/** Signed frame URL for an artefact (sandbox/sign.ts). updated_at busts the year-long cache after an edit.
 *  The trailing slash makes relative links (style.css) land on /<id>/<token>/style.css (§3, several files). */
export const frameUrl = async (a: { id: string; updated_at: number }) =>
  `${SANDBOX_ORIGIN}/${a.id}/${await frameToken(FRAME_SECRET, a.id, a.updated_at)}/`;

/** Only same-site paths, so ?next= can't send people to another site. Parsed the way browsers do:
 *  they drop tabs and line breaks and read \\ as /, so "/\t/evil.com" would mean //evil.com. */
export const safeNext = (next: string | null | undefined) => {
  const base = 'https://shelf.invalid';
  try {
    const u = new URL(next ?? '', base);
    if (next?.startsWith('/') && u.origin === base) return u.pathname + u.search + u.hash;
  } catch {}
  return '/';
};
