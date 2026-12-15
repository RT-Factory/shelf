-- AI calls per UTC day (business rules §5d), by key: 'u:<user id>' or 'a:<artefact id>'.
CREATE TABLE ai_usage (
  key TEXT NOT NULL,
  day INTEGER NOT NULL,
  n   INTEGER NOT NULL,
  PRIMARY KEY (key, day)
);
