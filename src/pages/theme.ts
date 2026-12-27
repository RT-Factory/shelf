// Saves the theme in a cookie, signed in or not. Used by the picker in the header.
import type { APIRoute } from 'astro';
import { safeNext } from '../lib/site';
import { asTheme } from '../lib/theme';

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData();
  const theme = asTheme(form.get('theme'));
  if (theme) cookies.set('theme', theme, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', secure: !import.meta.env.DEV });
  else cookies.delete('theme', { path: '/' });
  return redirect(safeNext(String(form.get('next') ?? '')), 303);
};
