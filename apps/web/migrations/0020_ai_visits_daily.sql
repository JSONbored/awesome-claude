-- Daily counts of visits from AI tools: a crawler or assistant fetching a
-- page, or a person arriving from an assistant's answer.
-- Counts only: no IP address, session, query text or full path.
CREATE TABLE IF NOT EXISTS ai_visits_daily (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  operator TEXT NOT NULL,
  token TEXT NOT NULL,
  purpose TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  section TEXT NOT NULL DEFAULT 'other',
  hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, operator, token, purpose, verified, section)
) WITHOUT ROWID;
