import type { APIRoute } from 'astro';
import { db, deleteFiles, getArtefact, isGone } from '../../../lib/db';

// §4: only the maker. File goes, row stays as a tombstone so saves show "removed".
// Votes, comments and reports for it are deleted. Saves stay.
export const POST: APIRoute = async ({ params, locals, redirect }) => {
  const a = await getArtefact(params.id!);
  if (!locals.user || isGone(a) || a!.owner_id !== locals.user.id) return new Response('Not found', { status: 404 });
  await deleteFiles(a!.id);
  await db().batch([
    db().prepare(`UPDATE artefacts SET deleted_at = ?, vote_count = 0 WHERE id = ?`).bind(Date.now(), a!.id),
    db().prepare(`DELETE FROM votes WHERE artefact_id = ?`).bind(a!.id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE artefact_id = ?)`).bind(a!.id),
    db().prepare(`DELETE FROM comments WHERE artefact_id = ?`).bind(a!.id),
    db().prepare(`DELETE FROM reports WHERE target_type = 'artefact' AND target_id = ?`).bind(a!.id),
  ]);
  return redirect('/dashboard?tab=published', 303);
};
