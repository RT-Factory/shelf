import type { APIRoute } from 'astro';
import { WEB_LIMITS, isWebAllowed } from '../../lib/webdata';

// §5c: an artefact's fetch(), sent here by src/scripts/bridge.ts. GET only, approved sites only,
// no cookies, text only. Answers are cached for a few minutes to stay inside the free plan.
// ponytail: no per-viewer rate limit; the cache and the short list keep it cheap. Add a Workers
// rate-limit binding if one site gets hammered.
const fail = (error: string, status: number) => Response.json({ error }, { status });

export const GET: APIRoute = async ({ url }) => {
  let target: URL;
  try { target = new URL(url.searchParams.get('url') ?? ''); } catch { return fail('That is not a web address.', 400); }
  if (!isWebAllowed(target)) return fail(`Shelf can’t read from ${target.hostname} yet. See the list on the “Made it with Claude?” page.`, 403);

  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(url.href);
  const hit = await cache?.match(key);
  if (hit) return hit;

  let res: Response;
  try {
    res = await fetch(target, { headers: { Accept: 'application/json, text/*;q=0.9', 'User-Agent': 'Shelf (artefact data)' }, redirect: 'follow', signal: AbortSignal.timeout(WEB_LIMITS.timeoutMs) });
  } catch {
    return fail(`${target.hostname} did not answer.`, 504);
  }
  if (!isWebAllowed(new URL(res.url || target.href))) return fail('That site sent us somewhere Shelf can’t read from.', 403);
  const type = res.headers.get('Content-Type') ?? 'text/plain';
  if (!/^(text\/|application\/([\w.+-]*json|xml|javascript))/i.test(type)) return fail('Shelf only passes on text and JSON.', 415);
  const body = await res.text();
  if (new TextEncoder().encode(body).length > WEB_LIMITS.maxBytes) return fail('That answer is bigger than 1 MB.', 413);

  const out = Response.json({ status: res.status, type, body }, { headers: { 'Cache-Control': `public, max-age=${WEB_LIMITS.cacheSeconds}` } });
  if (cache && res.ok) await cache.put(key, out.clone()).catch(() => {});
  return out;
};
