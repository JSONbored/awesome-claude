CREATE TABLE IF NOT EXISTS analytics_buffer (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  retry_at INTEGER NOT NULL,
  ciphertext TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS analytics_buffer_retry ON analytics_buffer (retry_at, id);
CREATE INDEX IF NOT EXISTS analytics_buffer_age ON analytics_buffer (created_at);
