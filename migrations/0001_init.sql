-- Shelf schema. See docs/implementation-plan.md "Data model".
-- Better Auth creates users, sessions, accounts and verifications in Phase 1.
-- ponytail: this minimal users table lets the foreign keys below resolve now; Phase 1
-- replaces it with Better Auth's schema plus display_name, role and created_at.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at INTEGER NOT NULL
);

CREATE TABLE artefacts (
  id          TEXT PRIMARY KEY,
  number      INTEGER NOT NULL UNIQUE,
  owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('tool','game','chart','learning','notes')),
  made_with   TEXT NOT NULL CHECK (made_with IN ('claude','chatgpt','gemini','other')),
  format      TEXT NOT NULL CHECK (format IN ('html','markdown')),
  r2_key      TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  vote_count  INTEGER NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 0,
  deleted_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX artefacts_newest ON artefacts(created_at DESC) WHERE hidden = 0 AND deleted_at IS NULL;
CREATE INDEX artefacts_top    ON artefacts(vote_count DESC, created_at DESC) WHERE hidden = 0 AND deleted_at IS NULL;

CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO counters (name, value) VALUES ('artefact_number', 0);

CREATE TABLE votes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, artefact_id)
);

CREATE TABLE saves (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  PRIMARY KEY (user_id, artefact_id)
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  artefact_id TEXT NOT NULL REFERENCES artefacts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('artefact','comment')),
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','hidden','dismissed')),
  created_at INTEGER NOT NULL,
  UNIQUE (target_type, target_id, user_id)
);

CREATE TABLE admin_log (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
