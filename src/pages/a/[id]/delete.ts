import type { APIRoute } from 'astro';
import { getArtefact, isGone, removeArtefact } from '../../../lib/db';

// §4: only the maker can delete.
export const POST: APIRoute = async ({ params, locals, redirect }) => {
  const a = await getArtefact(params.id!);
  if (!locals.user || isGone(a) || a!.owner_id !== locals.user.id) return new Response('Not found', { status: 404 });
  await removeArtefact(a!.id);
  return redirect('/dashboard#mine', 303);
};
