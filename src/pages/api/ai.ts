import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { canOpen, db, getArtefact } from '../../lib/db';
import { DAY_MS, RULES } from '../../lib/rules';

// §5d: an artefact asks an AI, sent here by src/scripts/bridge.ts. Signed-in viewers only, daily
// limits per viewer and per artefact, answered by Workers AI (not Claude: the page says so).
const fail = (error: string, status: number) => Response.json({ error }, { status });

type Msg = { role: string; content: unknown };
/** Anthropic-style content: a string, or blocks of which only text is supported. */
const text = (c: unknown): string | null => {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return null;
  const parts = c.map((b) => (b && b.type === 'text' && typeof b.text === 'string' ? b.text : null));
  return parts.includes(null) ? null : parts.join('\n');
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return fail('Send JSON.', 415);
  const r = (await request.json().catch(() => null)) as { artefact?: string; messages?: Msg[]; system?: unknown; max_tokens?: unknown } | null;
  if (!r || typeof r.artefact !== 'string' || !Array.isArray(r.messages) || r.messages.length === 0) return fail('Nothing to ask.', 400);
  const user = locals.user;
  if (!user) return fail('Sign in to use the AI in this artefact.', 401);
  // The Publish preview has no artefact yet; it counts against the maker only.
  const a = r.artefact === 'preview' ? null : await getArtefact(r.artefact);
  if (r.artefact !== 'preview' && !canOpen(a, user.id)) return fail('This artefact is gone.', 404);

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  const system = r.system === undefined ? '' : text(r.system);
  if (system === null) return fail('Only text can be sent to the AI.', 400);
  if (system) messages.push({ role: 'system', content: system });
  for (const m of r.messages) {
    const c = text(m?.content);
    if (c === null || (m.role !== 'user' && m.role !== 'assistant')) return fail('Only text can be sent to the AI. Pictures and files are not supported yet.', 400);
    messages.push({ role: m.role, content: c });
  }
  if (messages.reduce((n, m) => n + m.content.length, 0) > RULES.aiPromptChars)
    return fail(`Ask with up to ${RULES.aiPromptChars.toLocaleString('en')} characters.`, 413);
  const maxTokens = Math.min(Number(r.max_tokens) || RULES.aiMaxTokens, RULES.aiMaxTokens);

  // Count first, then ask: a refused call still counts, so retry loops can't get around the limit.
  const day = Math.floor(Date.now() / DAY_MS);
  const bump = (key: string) =>
    db().prepare(`INSERT INTO ai_usage (key, day, n) VALUES (?, ?, 1) ON CONFLICT (key, day) DO UPDATE SET n = n + 1 RETURNING n`).bind(key, day);
  const [u, art] = await db().batch<{ n: number }>([bump(`u:${user.id}`), bump(`a:${a?.id ?? 'preview'}`)]);
  if (u.results[0].n > RULES.aiPerUserPerDay) return fail(`You used the AI ${RULES.aiPerUserPerDay} times today. That’s the daily limit. Try again tomorrow.`, 429);
  if (a && art.results[0].n > RULES.aiPerArtefactPerDay) return fail('This artefact used all its AI answers for today. Try again tomorrow.', 429);

  const e = env as unknown as { AI?: Ai; AI_FAKE?: string };
  if (import.meta.env.DEV && e.AI_FAKE === '1') return Response.json({ text: `echo: ${messages.at(-1)!.content}`, model: 'fake' });
  if (!e.AI) return fail('AI is not set up on this site.', 503);
  try {
    const out = (await e.AI.run(RULES.aiModel as keyof AiModels, { messages, max_tokens: maxTokens } as never)) as { response?: string };
    return Response.json({ text: out.response ?? '', model: RULES.aiModelName });
  } catch {
    return fail('The AI is busy. Try again in a minute.', 503);
  }
};
