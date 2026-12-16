import { defineMiddleware } from 'astro:middleware';
import { auth } from './lib/auth';

// No other site may frame Shelf's pages (clickjacking on Vote, Save, Report, "Open it").
const HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export const onRequest = defineMiddleware(async (ctx, next) => {
  if (!ctx.url.pathname.startsWith('/api/auth/')) {
    const session = await auth.api.getSession({ headers: ctx.request.headers });
    ctx.locals.user = session?.user ?? null;
  }
  const res = await next();
  // ponytail: some redirects have read-only headers; they show no page, so skipping them is fine.
  try { for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v); } catch {}
  return res;
});
