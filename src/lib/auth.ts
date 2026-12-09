import { env } from 'cloudflare:workers';
import { betterAuth } from 'better-auth';
import { magicLink } from 'better-auth/plugins';
import { RULES } from './rules';
import { SITE_URL } from './site';
import { sendSignInLink } from './email';

const social: Record<string, { clientId: string; clientSecret: string }> = {};
if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
  social.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
  social.github = { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET };

/** Providers with keys set. The sign-in page only shows these. */
export const socialProviders = Object.keys(social) as ('google' | 'github')[];

export const auth = betterAuth({
  baseURL: SITE_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: env.DB,
  user: {
    modelName: 'users',
    additionalFields: { role: { type: 'string', defaultValue: 'user', input: false } },
  },
  session: {
    modelName: 'sessions',
    // Saves a D1 read on most requests. A signed-out user may look signed in for up to 5 minutes.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  account: {
    modelName: 'accounts',
    // §2: one account per verified email, whichever way they sign in.
    accountLinking: { enabled: true, trustedProviders: ['google', 'github'] },
  },
  verification: { modelName: 'verifications' },
  socialProviders: social,
  plugins: [
    magicLink({
      expiresIn: RULES.emailLinkMinutes * 60,
      sendMagicLink: ({ email, url }) => sendSignInLink(email, url),
    }),
  ],
});

export type User = typeof auth.$Infer.Session.user;
