-- SPDX ID of the source repository's license, as GitHub reports it. NULL until fetched, and for a repository with no
-- license or one GitHub does not recognize.
ALTER TABLE source_repo_signals ADD COLUMN license TEXT;
