-- Daily counts of hosted MCP requests by method, tool and client family.
-- Counts only: no IP address, session, query text or tool arguments.
CREATE TABLE IF NOT EXISTS mcp_usage_daily (
  day TEXT NOT NULL,
  method TEXT NOT NULL,
  tool TEXT NOT NULL DEFAULT '',
  client TEXT NOT NULL DEFAULT 'other',
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, method, tool, client)
) WITHOUT ROWID;
