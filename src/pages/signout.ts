import type { APIRoute } from 'astro';
import { auth } from '../lib/auth';

export const POST: APIRoute = async ({ request }) => {
  const res = await auth.api.signOut({ headers: request.headers, asResponse: true });
  const out = new Response(null, { status: 303, headers: { Location: '/' } });
  for (const c of res.headers.getSetCookie()) out.headers.append('Set-Cookie', c);
  return out;
};
