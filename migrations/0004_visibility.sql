-- Who can see an artefact (business rules §3). public: everywhere. unlisted: anyone with the link,
-- never listed. private: only the maker.
ALTER TABLE artefacts ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','unlisted','private'));
