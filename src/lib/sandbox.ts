import { env } from 'cloudflare:workers';

// Origin of the usercontent Worker. Local dev runs it with `npm run dev:sandbox`.
export const SANDBOX_ORIGIN = import.meta.env.DEV ? 'http://localhost:8788' : env.SANDBOX_ORIGIN;
