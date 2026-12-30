import { env } from 'cloudflare:workers';

/** Server check of a Turnstile token (business rules §3). Fails closed when not set up or not reachable. */
export async function checkTurnstile(token: FormDataEntryValue | null, ip: string | null): Promise<boolean> {
  if (typeof token !== 'string' || !token || !env.TURNSTILE_SECRET) return false;
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(10_000) });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (e) { // Turnstile is down, slow or sent a web page: the form asks the person to try again
    console.error('Turnstile check failed', e);
    return false;
  }
}
