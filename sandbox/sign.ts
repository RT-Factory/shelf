// Signed frame links (business rules §5). The main site signs /<id>/<version>; the sandbox only
// serves links it can check. A secret, not a cookie: the sandbox still has no login (AGENTS.md rule 2).
// The version is the artefact's updated_at. Every edit (also a change of who can see it) gives a new
// one, and the sandbox refuses old versions, so a link someone saw before stops working.

const enc = new TextEncoder();
const key = (secret: string) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** "<version>.<signature>", the second part of a frame path. */
export async function frameToken(secret: string, id: string, version: number | string) {
  return `${version}.${b64url(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(`${id}/${version}`)))}`;
}

/** The version, when the token was made by frameToken with this secret for this id. Else null. */
export async function checkToken(secret: string, id: string, token: string): Promise<string | null> {
  const m = /^(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!secret || !m) return null;
  const ok = await crypto.subtle.verify('HMAC', await key(secret), unb64url(m[2]), enc.encode(`${id}/${m[1]}`));
  return ok ? m[1] : null;
}
