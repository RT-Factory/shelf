-- "Make a copy" (business rules §4a): the artefact this one was copied from.
-- No foreign key: deleted artefacts stay as rows, and the link is only shown while the original is live.
ALTER TABLE artefacts ADD COLUMN copied_from TEXT;
