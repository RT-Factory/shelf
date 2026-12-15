import type { APIRoute } from 'astro';
import { canOpen, db, getArtefact } from '../../../lib/db';
import { safeNext } from '../../../lib/site';

// §8: save or unsave. Removing works even when the artefact is gone (the removed tile's button).
export const POST: APIRoute = async ({ params, request, locals, redirect }) => {
  const form = await request.formData();
  const next = safeNext(String(form.get('next') ?? ''));
  if (!locals.user) return redirect(`/signin?next=${encodeURIComponent(next)}`, 303);
  const id = params.id!;
  if (form.get('saved') === '1') {
    const a = await getArtefact(id);
    if (!canOpen(a, locals.user.id) || a.owner_id === locals.user.id) return new Response('You cannot save this.', { status: 400 });
    const now = Date.now();
    await db()
      .prepare(`INSERT OR IGNORE INTO saves (user_id, artefact_id, created_at, last_used_at) VALUES (?, ?, ?, ?)`)
      .bind(locals.user.id, id, now, now)
      .run();
  } else {
    await db().prepare(`DELETE FROM saves WHERE user_id = ? AND artefact_id = ?`).bind(locals.user.id, id).run();
  }
  return redirect(next, 303);
};
