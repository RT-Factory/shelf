// Votes, comments and reports: business rules §7, §9, §10, §11.
import { closeRooms, db, setFileHidden } from './db';
import { DAY_MS, RULES } from './rules';

export const REASONS = {
  spam: 'Spam or ads',
  trick: 'Tries to trick people, like asking for passwords',
  rude: 'Rude, hateful or harmful',
  copied: 'Copied from someone else',
  broken: 'It doesn’t work',
  other: 'Something else',
} as const;
export type Reason = keyof typeof REASONS;
export const isReason = (v: unknown): v is Reason => typeof v === 'string' && v in REASONS;

/** §7: toggle. The count is recounted in the same transaction, so it can't drift. */
export async function setVote(userId: string, artefactId: string, on: boolean) {
  const recount = db()
    .prepare(`UPDATE artefacts SET vote_count = (SELECT COUNT(*) FROM votes WHERE artefact_id = ?1) WHERE id = ?1`)
    .bind(artefactId);
  const change = on
    ? db().prepare(`INSERT OR IGNORE INTO votes (user_id, artefact_id, created_at) VALUES (?, ?, ?)`).bind(userId, artefactId, Date.now())
    : db().prepare(`DELETE FROM votes WHERE user_id = ? AND artefact_id = ?`).bind(userId, artefactId);
  await db().batch([change, recount]);
}

export interface Comment {
  id: string;
  artefact_id: string;
  user_id: string;
  user_name: string;
  parent_id: string | null;
  body: string;
  created_at: number;
}

/** Visible comments, newest threads first, replies oldest first under their top comment. */
export async function listComments(artefactId: string) {
  const { results } = await db()
    .prepare(
      `SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.artefact_id = ? AND c.hidden = 0 ORDER BY c.created_at DESC`,
    )
    .bind(artefactId)
    .all<Comment>();
  const top = results.filter((c) => !c.parent_id);
  const replies = (id: string) => results.filter((c) => c.parent_id === id).reverse();
  const threads = top.map((c) => ({ ...c, replies: replies(c.id) }));
  // Replies under a hidden top comment are not shown, so they are not counted either.
  return { count: threads.reduce((n, t) => n + 1 + t.replies.length, 0), threads };
}

/** §9. Returns an error message, or null when posted. */
export async function addComment(userId: string, artefactId: string, body: string, replyTo: string | null): Promise<string | null> {
  const text = body.trim();
  if (text.length < RULES.comment.min || text.length > RULES.comment.max)
    return `Write ${RULES.comment.min} to ${RULES.comment.max.toLocaleString('en')} characters.`;
  const recent = await db()
    .prepare(`SELECT COUNT(*) AS n FROM comments WHERE user_id = ? AND created_at > ?`)
    .bind(userId, Date.now() - DAY_MS)
    .first<number>('n');
  if ((recent ?? 0) >= RULES.commentsPerDay)
    return `You’ve written ${RULES.commentsPerDay} comments today. That’s the daily limit. Try again tomorrow.`;
  let parent: string | null = null;
  if (replyTo) {
    // One level only: a reply to a reply goes under the same top comment.
    const p = await db()
      .prepare(`SELECT id, parent_id FROM comments WHERE id = ? AND artefact_id = ? AND hidden = 0`)
      .bind(replyTo, artefactId)
      .first<{ id: string; parent_id: string | null }>();
    if (!p) return 'That comment is gone.';
    parent = p.parent_id ?? p.id;
  }
  await db()
    .prepare(`INSERT INTO comments (id, artefact_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), artefactId, userId, parent, text, Date.now())
    .run();
  return null;
}

/** §10. One report per user per item; a second replaces the first. Auto-hides at the threshold. */
export async function report(userId: string, type: 'artefact' | 'comment', targetId: string, reason: Reason, note: string) {
  await db()
    .prepare(
      `INSERT INTO reports (id, target_type, target_id, user_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (target_type, target_id, user_id) DO UPDATE SET reason = excluded.reason, note = excluded.note,
         created_at = excluded.created_at, status = 'open'`,
    )
    .bind(crypto.randomUUID(), type, targetId, userId, reason, note.trim().slice(0, RULES.reportNoteMax) || null, Date.now())
    .run();
  const n = await db()
    .prepare(`SELECT COUNT(*) AS n FROM reports WHERE target_type = ? AND target_id = ? AND status = 'open'`)
    .bind(type, targetId)
    .first<number>('n');
  // Reports stay open, so the item waits on the admin page.
  if ((n ?? 0) >= RULES.autoHideReports) await setHidden(type, targetId, true);
}

export async function setHidden(type: 'artefact' | 'comment', id: string, hidden: boolean) {
  await db().prepare(`UPDATE ${type === 'artefact' ? 'artefacts' : 'comments'} SET hidden = ? WHERE id = ?`).bind(hidden ? 1 : 0, id).run();
  if (type === 'artefact') await setFileHidden(id, hidden);
  if (type === 'artefact' && hidden) await closeRooms(id); // §5e
}

/** §11: hide, dismiss, show. Every action is logged. */
export async function adminAction(adminId: string, action: 'hide' | 'dismiss' | 'show', type: 'artefact' | 'comment', id: string) {
  if (action === 'hide') await setHidden(type, id, true);
  else await setHidden(type, id, false); // dismiss: item stays (undoes an auto-hide); show: undo a hide
  const status = action === 'hide' ? 'hidden' : 'dismissed';
  await db().batch([
    db()
      .prepare(`UPDATE reports SET status = ? WHERE target_type = ? AND target_id = ?${action === 'show' ? '' : ` AND status = 'open'`}`)
      .bind(status, type, id),
    db()
      .prepare(`INSERT INTO admin_log (id, admin_id, action, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), adminId, action, type, id, Date.now()),
  ]);
}
