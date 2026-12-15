import type { APIRoute } from 'astro';
import { canOpen, getArtefact } from '../../../lib/db';
import { setVote } from '../../../lib/community';
import { safeNext } from '../../../lib/site';

export const POST: APIRoute = async ({ params, request, locals, redirect }) => {
  const form = await request.formData();
  const next = safeNext(String(form.get('next') ?? ''));
  if (!locals.user) return redirect(`/signin?next=${encodeURIComponent(next)}`, 303);
  const a = await getArtefact(params.id!);
  // §7: makers cannot vote for their own artefact.
  if (!canOpen(a, locals.user.id) || a.owner_id === locals.user.id) return new Response('You cannot vote for this.', { status: 400 });
  await setVote(locals.user.id, a!.id, form.get('voted') === '1');
  return redirect(next, 303);
};
