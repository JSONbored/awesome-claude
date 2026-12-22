-- What GitHub reports as the source repository's license: an SPDX ID, NOASSERTION for one it cannot name, or NONE for
-- a repository without one. NULL until fetched.
ALTER TABLE source_repo_signals ADD COLUMN license TEXT;
