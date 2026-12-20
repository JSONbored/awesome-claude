-- Uptime of the public services, written by the status probe (.github/workflows/status-probe.yml).
-- One row per day and service with check and failure counts, and one row per outage.
CREATE TABLE IF NOT EXISTS status_checks_daily (
  day TEXT NOT NULL,
  service TEXT NOT NULL,
  checks INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  latency_ms_total INTEGER NOT NULL DEFAULT 0,
  last_checked_at TEXT NOT NULL DEFAULT '',
  last_ok INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, service)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS status_incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service TEXT NOT NULL,
  started_at TEXT NOT NULL,
  resolved_at TEXT,
  detail TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS status_incidents_started ON status_incidents (started_at);
