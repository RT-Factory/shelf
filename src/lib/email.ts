import { env } from 'cloudflare:workers';

// ponytail: Resend over HTTP. Needs a verified sending domain, so email sign-in stays off in
// production until the real name and domain exist (EMAIL_FROM + RESEND_API_KEY set).
export const emailReady = () => import.meta.env.DEV || (!!env.RESEND_API_KEY && !!env.EMAIL_FROM);

/** Dev only: the last sign-in link per email, shown on the "check your email" page. */
export const devLinks = new Map<string, string>();

export async function sendSignInLink(to: string, url: string) {
  if (import.meta.env.DEV) {
    devLinks.set(to, url);
    console.log(`[dev] sign-in link for ${to}: ${url}`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to,
      subject: 'Your sign-in link',
      text: `Open this link to sign in. It works for 15 minutes, once.\n\n${url}\n\nDid not ask for this? You can ignore this email.`,
    }),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status}`);
}
