-- Shared data (business rules §5b): window.storage with shared = true. One row per artefact and key.
CREATE TABLE shared_data (
  artefact_id TEXT NOT NULL REFERENCES artefacts(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  value       TEXT NOT NULL,
  updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (artefact_id, key)
);

-- Writes per user per UTC day, for the daily limit.
CREATE TABLE shared_writes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     INTEGER NOT NULL,
  n       INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
