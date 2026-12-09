CREATE UNIQUE INDEX IF NOT EXISTS idx_commercial_placements_receipt_identity
  ON commercial_placements (lower(trim(checkout_provider)), trim(checkout_ref))
  WHERE trim(checkout_provider) <> ''
    AND trim(checkout_ref) <> '';
