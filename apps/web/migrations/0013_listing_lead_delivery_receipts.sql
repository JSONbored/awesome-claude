CREATE TABLE IF NOT EXISTS listing_lead_delivery_receipts (
  lead_id INTEGER NOT NULL REFERENCES listing_leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'discord')),
  state TEXT NOT NULL CHECK (state IN ('accepted', 'failed', 'unconfigured')),
  provider_message_id TEXT,
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (lead_id, channel)
);
