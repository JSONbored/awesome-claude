CREATE TABLE IF NOT EXISTS brief_preview_receipts (
  issue_number INTEGER PRIMARY KEY REFERENCES brief_issues(number) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
