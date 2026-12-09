// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  // Sessions live in D1 via Better Auth (Phase 1), so no Astro KV sessions.
  session: false,
  // No image transforms needed, so no Images binding. The adapter accepts false but its types say string.
  adapter: cloudflare({
    imageService: 'passthrough',
    // @ts-expect-error see above
    imagesBindingName: false,
  }),
});
