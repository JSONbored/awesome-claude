CREATE TABLE IF NOT EXISTS listing_inbox_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  recipient TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listing_inbox_notices (
  lead_id INTEGER PRIMARY KEY REFERENCES listing_leads(id) ON DELETE CASCADE,
  batch TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'accepted', 'delivered', 'bounced', 'failed', 'review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  first_attempt TEXT,
  last_attempt TEXT,
  provider_message_id TEXT
);

CREATE INDEX IF NOT EXISTS listing_inbox_pending ON listing_inbox_notices(state, batch);
CREATE INDEX IF NOT EXISTS listing_inbox_provider ON listing_inbox_notices(provider_message_id);

CREATE TRIGGER IF NOT EXISTS queue_listing_inbox
AFTER INSERT ON listing_leads
WHEN NEW.kind = 'tool' AND NEW.tier_interest IN ('featured', 'sponsored')
  AND EXISTS (SELECT 1 FROM listing_inbox_config WHERE id = 1)
BEGIN
  INSERT INTO listing_inbox_notices (lead_id, batch) VALUES (NEW.id, 'lead-' || NEW.id);
END;
