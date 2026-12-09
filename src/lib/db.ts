import { env } from 'cloudflare:workers';
import { DAY_MS, RULES, type Format, type Kind, type MadeWith } from './rules';
import { markdownToHtml } from './markdown';

export const db = () => env.DB;

export interface Artefact {
  id: string;
  number: number;
  owner_id: string | null;
  owner_name: string | null;
  title: string;
  description: string;
  kind: Kind;
  made_with: MadeWith;
  format: Format;
  r2_key: string;
  size_bytes: number;
  vote_count: number;
  hidden: number;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

const SELECT = `SELECT a.*, u.name AS owner_name FROM artefacts a LEFT JOIN users u ON u.id = a.owner_id`;
/** Artefacts that may appear anywhere public (§6). */
export const LIVE = `a.hidden = 0 AND a.deleted_at IS NULL`;

export const getArtefact = (id: string) =>
  db().prepare(`${SELECT} WHERE a.id = ?`).bind(id).first<Artefact>();

export const isAdmin = (u: { role?: unknown } | null | undefined) => u?.role === 'admin';

export const isGone = (a: Artefact | null) => !a || a.hidden === 1 || a.deleted_at !== null;

/** 12 url-safe random characters (72 bits). */
export function newId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b & 63]).join('');
}

/** §3: null when the user may publish, else the time they may publish again. */
export async function nextPublishAllowedAt(userId: string, now = Date.now()): Promise<number | null> {
  const { results } = await db()
    .prepare(`SELECT created_at FROM artefacts WHERE owner_id = ? AND created_at > ? ORDER BY created_at ASC`)
    .bind(userId, now - DAY_MS)
    .all<{ created_at: number }>();
  if (results.length < RULES.publishesPerDay) return null;
  return results[results.length - RULES.publishesPerDay].created_at + DAY_MS;
}

// R2 layout: a/<id>/page.html is what the sandbox runs. Markdown also keeps a/<id>/source.md.
export const pageKey = (id: string) => `a/${id}/page.html`;
export const sourceKey = (id: string, format: Format) => (format === 'markdown' ? `a/${id}/source.md` : pageKey(id));

export async function putFiles(id: string, format: Format, content: string, title: string) {
  const page = format === 'markdown' ? markdownToHtml(content, title) : content;
  const meta = { httpMetadata: { contentType: 'text/html; charset=utf-8' } };
  await env.FILES.put(pageKey(id), page, meta);
  if (format === 'markdown') await env.FILES.put(sourceKey(id, format), content, { httpMetadata: { contentType: 'text/markdown; charset=utf-8' } });
  else await env.FILES.delete(`a/${id}/source.md`); // an edit may switch Markdown to HTML
}

/** Admin hide (§11): the sandbox refuses files marked hidden. R2 can't edit metadata in place, so re-put. */
export async function setFileHidden(id: string, hidden: boolean) {
  const obj = await env.FILES.get(pageKey(id));
  if (!obj) return;
  await env.FILES.put(pageKey(id), await obj.arrayBuffer(), {
    httpMetadata: obj.httpMetadata,
    customMetadata: hidden ? { hidden: '1' } : {},
  });
}

export const deleteFiles = (id: string) => env.FILES.delete([pageKey(id), `a/${id}/source.md`]);

export async function readSource(a: Artefact) {
  const obj = await env.FILES.get(sourceKey(a.id, a.format));
  return obj ? obj.text() : null;
}

/** Ids from `ids` that this user has saved (or voted for, with table 'votes'). */
export async function savedIds(userId: string | undefined, ids: string[], table: 'saves' | 'votes' = 'saves'): Promise<Set<string>> {
  if (!userId || ids.length === 0) return new Set();
  const { results } = await db()
    .prepare(`SELECT artefact_id FROM ${table} WHERE user_id = ? AND artefact_id IN (${ids.map(() => '?').join(',')})`)
    .bind(userId, ...ids)
    .all<{ artefact_id: string }>();
  return new Set(results.map((r) => r.artefact_id));
}

export interface BrowseQuery { sort: 'new' | 'top'; kind?: Kind; ai?: MadeWith; ownerId?: string; limit: number }

/** §6. Fetches one extra row so the page knows whether to offer "Show more". */
export async function listArtefacts(q: BrowseQuery): Promise<{ items: Artefact[]; more: boolean }> {
  const where = [LIVE];
  const args: unknown[] = [];
  if (q.kind) { where.push('a.kind = ?'); args.push(q.kind); }
  if (q.ai) { where.push('a.made_with = ?'); args.push(q.ai); }
  if (q.ownerId) { where.push('a.owner_id = ?'); args.push(q.ownerId); }
  const order = q.sort === 'top' ? 'a.vote_count DESC, a.created_at DESC' : 'a.created_at DESC';
  const { results } = await db()
    .prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`)
    .bind(...args, q.limit + 1)
    .all<Artefact>();
  return { items: results.slice(0, q.limit), more: results.length > q.limit };
}

/** §4: delete an artefact. File goes; row stays as a tombstone so saves show "removed".
 *  Its votes, comments and reports go too. Saves stay. */
export async function removeArtefact(id: string) {
  await deleteFiles(id);
  await db().batch([
    db().prepare(`UPDATE artefacts SET deleted_at = ?, vote_count = 0 WHERE id = ?`).bind(Date.now(), id),
    db().prepare(`DELETE FROM votes WHERE artefact_id = ?`).bind(id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE artefact_id = ?)`).bind(id),
    db().prepare(`DELETE FROM comments WHERE artefact_id = ?`).bind(id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'artefact' AND target_id = ?`).bind(id),
  ]);
}

/** §2: delete an account. Artefacts and comments go with it, votes they gave are removed. */
export async function deleteAccount(userId: string) {
  const { results: mine } = await db()
    .prepare(`SELECT id FROM artefacts WHERE owner_id = ? AND deleted_at IS NULL`)
    .bind(userId)
    .all<{ id: string }>();
  for (const a of mine) await removeArtefact(a.id);
  const { results: voted } = await db().prepare(`SELECT artefact_id FROM votes WHERE user_id = ?`).bind(userId).all<{ artefact_id: string }>();
  await db().batch([
    db().prepare(`DELETE FROM reports WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE user_id = ?)`).bind(userId),
    // Users cascade: sessions, accounts, votes, saves, comments (and their replies), reports they sent.
    db().prepare(`DELETE FROM users WHERE id = ?`).bind(userId),
    ...voted.map((v) =>
      db().prepare(`UPDATE artefacts SET vote_count = (SELECT COUNT(*) FROM votes WHERE artefact_id = ?1) WHERE id = ?1`).bind(v.artefact_id),
    ),
  ]);
}
