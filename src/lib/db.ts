import { env } from 'cloudflare:workers';
import { DAY_MS, RULES, assetType, type Format, type Kind, type MadeWith, type Visibility } from './rules';
import { markdownToHtml } from './markdown';
import { mermaidPage, reactPage, svgPage } from './formats';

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
  format: 'html' | 'markdown';
  /** Set for code types stored as format 'html' (migrations/0003). Use typeOf(). */
  source_type: Exclude<Format, 'html' | 'markdown'> | null;
  r2_key: string;
  size_bytes: number;
  vote_count: number;
  visibility: Visibility;
  copied_from: string | null;
  hidden: number;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

const SELECT = `SELECT a.*, u.name AS owner_name FROM artefacts a LEFT JOIN users u ON u.id = a.owner_id`;
/** Artefacts that may be listed anywhere public (§6). */
export const LIVE = `a.hidden = 0 AND a.deleted_at IS NULL AND a.visibility = 'public'`;

export const getArtefact = (id: string) =>
  db().prepare(`${SELECT} WHERE a.id = ?`).bind(id).first<Artefact>();

export const isAdmin = (u: { role?: unknown } | null | undefined) => u?.role === 'admin';

export const isGone = (a: Artefact | null) => !a || a.hidden === 1 || a.deleted_at !== null;

/** §3: may this user open it? Private ones are the maker's alone. Unlisted ones open by link. */
export const canOpen = (a: Artefact | null, userId: string | undefined): a is Artefact =>
  !isGone(a) && (a!.visibility !== 'private' || a!.owner_id === userId);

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

/** The code type the maker picked. */
export const typeOf = (a: Pick<Artefact, 'format' | 'source_type'>): Format => a.source_type ?? a.format;
/** DB columns for a code type (see migrations/0003). */
export const typeColumns = (t: Format) =>
  t === 'html' || t === 'markdown' ? { format: t, source_type: null } : { format: 'html' as const, source_type: t };

// R2 layout: a/<id>/page.html is what the sandbox runs. Other types also keep a/<id>/source.<ext>.
export const pageKey = (id: string) => `a/${id}/page.html`;
const EXT: Record<Exclude<Format, 'html'>, string> = { markdown: 'md', svg: 'svg', mermaid: 'mmd', react: 'jsx' };
const sourceKeys = (id: string) => Object.values(EXT).map((e) => `a/${id}/source.${e}`);
export const sourceKey = (id: string, t: Format) => (t === 'html' ? pageKey(id) : `a/${id}/source.${EXT[t]}`);

/** Server-side page for the sandbox. */
export function toPage(t: Format, content: string, title: string) {
  if (t === 'markdown') return markdownToHtml(content, title);
  if (t === 'svg') return svgPage(content, title);
  if (t === 'mermaid') return mermaidPage(content, title);
  if (t === 'react') return reactPage(content, title);
  return content;
}

/** `version` is the artefact's new updated_at: the sandbox only serves links signed for it (sandbox/sign.ts). */
export async function putFiles(id: string, t: Format, content: string, title: string, version: number) {
  await env.FILES.put(pageKey(id), toPage(t, content, title), {
    httpMetadata: { contentType: 'text/html; charset=utf-8' },
    customMetadata: { v: String(version) },
  });
  await env.FILES.delete(sourceKeys(id).filter((k) => k !== sourceKey(id, t))); // an edit may change the type
  if (t !== 'html') await env.FILES.put(sourceKey(id, t), content, { httpMetadata: { contentType: 'text/plain; charset=utf-8' } });
}

/** Admin hide (§11): the sandbox refuses files marked hidden. R2 can't edit metadata in place, so re-put. */
export async function setFileHidden(id: string, hidden: boolean) {
  const obj = await env.FILES.get(pageKey(id));
  if (!obj) return;
  const { hidden: _, ...keep } = obj.customMetadata ?? {}; // keep the version (v)
  await env.FILES.put(pageKey(id), await obj.arrayBuffer(), {
    httpMetadata: obj.httpMetadata,
    customMetadata: hidden ? { ...keep, hidden: '1' } : keep,
  });
}

/** §5e: hiding or deleting an artefact closes its live rooms (src/room.ts). */
export const closeRooms = (id: string) => env.ROOMS.get(env.ROOMS.idFromName(id)).closeAll(id);

// §3: files next to an HTML page live at a/<id>/files/<name>. The sandbox serves them at /<id>/<v>/<name>.
const assetPrefix = (id: string) => `a/${id}/files/`;

export async function listAssets(id: string): Promise<{ name: string; size: number }[]> {
  const out: { name: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.FILES.list({ prefix: assetPrefix(id), cursor });
    out.push(...page.objects.map((o) => ({ name: o.key.slice(assetPrefix(id).length), size: o.size })));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** Replaces all of an artefact's extra files. Names are checked by the caller (assetNameError). */
export async function putAssets(id: string, files: { name: string; data: ArrayBuffer }[]) {
  const old = await listAssets(id);
  if (old.length) await env.FILES.delete(old.map((f) => assetPrefix(id) + f.name));
  for (const f of files) await env.FILES.put(assetPrefix(id) + f.name, f.data, { httpMetadata: { contentType: assetType(f.name) } });
}

/** Make a copy (§4a): the copy gets the original's extra files. */
export async function copyAssets(from: string, to: string) {
  const files = [];
  for (const f of await listAssets(from)) {
    const obj = await env.FILES.get(assetPrefix(from) + f.name);
    if (obj) files.push({ name: f.name, data: await obj.arrayBuffer() });
  }
  if (files.length) await putAssets(to, files);
}

export const deleteFiles = async (id: string) => {
  await env.FILES.delete([pageKey(id), ...sourceKeys(id), ...(await listAssets(id)).map((f) => assetPrefix(id) + f.name)]);
};

export async function readSource(a: Artefact) {
  const obj = await env.FILES.get(sourceKey(a.id, typeOf(a)));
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

/** `mine`: the maker looking at their own profile also sees unlisted and private ones. */
export interface BrowseQuery { sort: 'new' | 'top'; kind?: Kind; ai?: MadeWith; ownerId?: string; mine?: boolean; limit: number }

/** §6. Fetches one extra row so the page knows whether to offer "Show more". */
export async function listArtefacts(q: BrowseQuery): Promise<{ items: Artefact[]; more: boolean }> {
  const where = [q.mine ? 'a.hidden = 0 AND a.deleted_at IS NULL' : LIVE];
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
  await closeRooms(id);
  await db().batch([
    db().prepare(`UPDATE artefacts SET deleted_at = ?, vote_count = 0 WHERE id = ?`).bind(Date.now(), id),
    db().prepare(`DELETE FROM votes WHERE artefact_id = ?`).bind(id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE artefact_id = ?)`).bind(id),
    db().prepare(`DELETE FROM comments WHERE artefact_id = ?`).bind(id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'artefact' AND target_id = ?`).bind(id),
    db().prepare(`DELETE FROM shared_data WHERE artefact_id = ?`).bind(id),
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
