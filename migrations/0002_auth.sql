-- Replace the stand-in users table with Better Auth's tables (schema from @better-auth/cli, v1.7).
-- Columns in these four tables are camelCase because Better Auth names them. Our own tables stay snake_case.
-- `name` is the display name. `role` is 'user' or 'admin', set by hand (business rules §2).
DROP TABLE users;

CREATE TABLE users (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL,
  "image" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'user' CHECK ("role" IN ('user','admin'))
);

CREATE TABLE sessions (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expiresAt" DATE NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES users ("id") ON DELETE CASCADE
);

CREATE TABLE accounts (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES users ("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" DATE,
  "refreshTokenExpiresAt" DATE,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE TABLE verifications (
  "id" TEXT NOT NULL PRIMARY KEY,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" DATE NOT NULL,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE INDEX sessions_userId_idx ON sessions ("userId");
CREATE INDEX accounts_userId_idx ON accounts ("userId");
CREATE INDEX verifications_identifier_idx ON verifications ("identifier");

-- Daily limits count a user's recent rows (implementation plan, "Data model").
CREATE INDEX artefacts_owner ON artefacts(owner_id, created_at DESC);
CREATE INDEX comments_user ON comments(user_id, created_at DESC);
CREATE INDEX saves_user ON saves(user_id);
