import type { APIRoute } from 'astro';
import { SITE_URL } from '../lib/site';

const PRIVATE = ['/publish', '/dashboard', '/settings', '/signin', '/report', '/admin/', '/api/'];
export const GET: APIRoute = () =>
  new Response(`User-agent: *\n${PRIVATE.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
