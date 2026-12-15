import type { APIRoute } from 'astro';
import { canOpen, db, getArtefact } from '../../../../lib/db';
import { DAY_MS, RULES } from '../../../../lib/rules';

// §5b: shared data for one artefact (window.storage with shared = true), called by src/scripts/bridge.ts.
// Anyone who can open the artefact can read. Only signed-in users can write, within the limits.
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const bytes = (s: string) => new TextEncoder().encode(s).length;

export const POST: APIRoute = async ({ params, request, locals }) => {
  // JSON only: other sites can't send that cross-site without a CORS preflight, which we never allow.
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return fail('Send JSON.', 415);
  const a = await getArtefact(params.id!);
  if (!canOpen(a, locals.user?.id)) return fail('This artefact is gone.', 404);
  const r = (await request.json().catch(() => null)) as { op?: string; key?: unknown; value?: unknown; prefix?: unknown } | null;
  if (!r || !['get', 'set', 'delete', 'list'].includes(r.op ?? '')) return fail('Unknown storage call.');

  if (r.op === 'list') {
    const prefix = typeof r.prefix === 'string' ? r.prefix : '';
    const { results } = await db()
      .prepare(`SELECT key FROM shared_data WHERE artefact_id = ? AND substr(key, 1, ?) = ? ORDER BY key`)
      .bind(a.id, prefix.length, prefix)
      .all<{ key: string }>();
    return Response.json({ keys: results.map((x) => x.key), prefix, shared: true });
  }
  if (typeof r.key !== 'string' || !r.key || r.key.length > RULES.storageKeyMax) return fail(`Keys are 1 to ${RULES.storageKeyMax} characters.`);
  const key = r.key;

  if (r.op === 'get') {
    const row = await db().prepare(`SELECT value FROM shared_data WHERE artefact_id = ? AND key = ?`).bind(a.id, key).first<{ value: string }>();
    return Response.json(row ? { key, value: row.value, shared: true } : null);
  }

  const user = locals.user;
  if (!user) return fail('Sign in to save shared data.', 401);
  const day = Math.floor(Date.now() / DAY_MS);
  const n = await db()
    .prepare(`INSERT INTO shared_writes (user_id, day, n) VALUES (?, ?, 1) ON CONFLICT (user_id, day) DO UPDATE SET n = n + 1 RETURNING n`)
    .bind(user.id, day)
    .first<number>('n');
  if ((n ?? 0) > RULES.sharedWritesPerDay) return fail(`You saved shared data ${RULES.sharedWritesPerDay} times today. That’s the daily limit.`, 429);

  if (r.op === 'delete') {
    await db().prepare(`DELETE FROM shared_data WHERE artefact_id = ? AND key = ?`).bind(a.id, key).run();
    return Response.json({ key, deleted: true, shared: true });
  }
  if (typeof r.value !== 'string') return fail('Values must be text.');
  const size = bytes(key) + bytes(r.value);
  if (bytes(r.value) > RULES.sharedValueBytes) return fail(`One shared value can be up to ${RULES.sharedValueBytes / 1024} KB.`, 413);
  // ponytail: the size check and the write are two statements, so two writers at once can pass the cap by one value.
  const used = await db()
    .prepare(`SELECT COALESCE(SUM(length(CAST(key AS BLOB)) + length(CAST(value AS BLOB))), 0) AS n FROM shared_data WHERE artefact_id = ? AND key != ?`)
    .bind(a.id, key)
    .first<number>('n');
  if ((used ?? 0) + size > RULES.sharedBytes) return fail('This artefact’s shared data is full.', 413);
  await db()
    .prepare(
      `INSERT INTO shared_data (artefact_id, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (artefact_id, key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(a.id, key, r.value, user.id, Date.now())
    .run();
  return Response.json({ key, value: r.value, shared: true });
};
