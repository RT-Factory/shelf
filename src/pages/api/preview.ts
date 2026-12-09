import type { APIRoute } from 'astro';
import { markdownToHtml } from '../../lib/markdown';
import { RULES } from '../../lib/rules';

// Markdown preview for the Publish page. Returns JSON, never HTML: user content is not served
// as a page from the main site (AGENTS.md rule 1). The sandbox preview frame runs it.
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const md = await request.text();
  if (md.length > RULES.maxBytes) return new Response(null, { status: 413 });
  return Response.json({ html: markdownToHtml(md, 'Preview') });
};
