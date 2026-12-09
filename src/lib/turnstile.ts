import { env } from 'cloudflare:workers';

/** Server check of a Turnstile token (business rules §3). Fails closed when not set up. */
export async function checkTurnstile(token: FormDataEntryValue | null, ip: string | null): Promise<boolean> {
  if (typeof token !== 'string' || !token || !env.TURNSTILE_SECRET) return false;
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}
