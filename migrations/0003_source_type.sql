-- Code types beyond HTML and Markdown (business rules §3).
-- ponytail: `format` keeps its old CHECK ('html','markdown'). Changing a CHECK in SQLite means
-- rebuilding the table, and DROP TABLE would cascade-delete votes, saves and comments.
-- So new types are stored as format = 'html' (what the sandbox runs) plus source_type.
ALTER TABLE artefacts ADD COLUMN source_type TEXT CHECK (source_type IN ('svg','mermaid','react'));
