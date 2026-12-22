-- What the weekly check of the listed MCP servers found (.github/workflows/scheduled-server-checks.yml).
CREATE TABLE IF NOT EXISTS server_checks (
  slug TEXT PRIMARY KEY,
  -- Stands for the config that was started. A result counts only for the config that it was made with.
  setup TEXT NOT NULL,
  -- The last answer: a list of tools (their names as a JSON array, and the length of their definitions), a start
  -- without tools, or a request to sign in.
  answer TEXT CHECK (answer IN ('tools', 'starts', 'sign-in')),
  tools TEXT,
  size INTEGER,
  version TEXT,
  answered_at TEXT,
  -- The last check: when it ran, why it got no answer, and how many in a row got none.
  checked_at TEXT NOT NULL,
  reason TEXT,
  failures INTEGER NOT NULL DEFAULT 0
);
