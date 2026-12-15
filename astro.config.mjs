// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { existsSync, readFileSync } from 'node:fs';

// Workers AI has no local mode, so dev connects to Cloudflare for it (needs `wrangler login`).
// With AI_FAKE=1 in .dev.vars the AI is never called, so stay fully local: no account needed.
const aiFake = existsSync('.dev.vars') && /^AI_FAKE=1\s*$/m.test(readFileSync('.dev.vars', 'utf8'));

export default defineConfig({
  output: 'server',
  // Sessions live in D1 via Better Auth (Phase 1), so no Astro KV sessions.
  session: false,
  // No image transforms needed, so no Images binding. The adapter accepts false but its types say string.
  adapter: cloudflare({
    imageService: 'passthrough',
    remoteBindings: !aiFake,
    // @ts-expect-error see above
    imagesBindingName: false,
  }),
});
