-- When someone last pushed to the source repository. It replaces repo_updated_at, which holds GitHub's `updated_at` and
-- moves with every new star. NULL until fetched.
ALTER TABLE source_repo_signals ADD COLUMN pushed_at TEXT;

-- 1 when the repository's owner has archived it on GitHub, 0 when not. NULL until fetched.
ALTER TABLE source_repo_signals ADD COLUMN archived INTEGER;
