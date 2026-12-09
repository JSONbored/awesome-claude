CREATE TABLE IF NOT EXISTS brief_deliveries (
  issue_number INTEGER PRIMARY KEY REFERENCES brief_issues(number) ON DELETE CASCADE,
  broadcast_id TEXT NOT NULL UNIQUE,
  send_claimed_at TEXT
);
