import type { APIRoute } from 'astro';
import { db } from '../lib/db';
import { SITE_URL } from '../lib/site';

// ponytail: one sitemap, newest 5000 artefacts; split into a sitemap index past ~50k URLs.
export const GET: APIRoute = async () => {
  const { results } = await db()
    .prepare(`SELECT id, updated_at FROM artefacts WHERE hidden = 0 AND deleted_at IS NULL AND visibility = 'public' ORDER BY created_at DESC LIMIT 5000`)
    .all<{ id: string; updated_at: number }>();
  const urls = [
    ...['/', '/rules', '/privacy', '/safety', '/from-claude', '/rooms'].map((p) => `<url><loc>${SITE_URL}${p}</loc></url>`),
    ...results.map((a) => `<url><loc>${SITE_URL}/a/${a.id}</loc><lastmod>${new Date(a.updated_at).toISOString()}</lastmod></url>`),
  ];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
};
