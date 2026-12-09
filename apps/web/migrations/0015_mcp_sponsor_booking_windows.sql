CREATE VIEW IF NOT EXISTS mcp_sponsor_invalid_bookings AS
WITH bookings AS (
  SELECT id, julianday(starts_at) AS starts_on, julianday(expires_at) AS expires_on
  FROM commercial_placements
  WHERE target_kind = 'entry'
    AND target_key LIKE 'mcp:%'
    AND tier = 'sponsored'
    AND disclosure = 'sponsored'
    AND status = 'active'
    AND trim(coalesce(checkout_provider, '')) <> ''
    AND trim(coalesce(checkout_ref, '')) <> ''
)
SELECT booking.id
FROM bookings AS booking
WHERE booking.starts_on IS NULL
   OR booking.expires_on IS NULL
   OR booking.starts_on >= booking.expires_on
   OR EXISTS (
     SELECT 1 FROM bookings AS other
     WHERE other.id <> booking.id
       AND other.starts_on < booking.expires_on
       AND other.expires_on > booking.starts_on
   );

CREATE TRIGGER IF NOT EXISTS mcp_sponsor_validate_booking_insert
AFTER INSERT ON commercial_placements
WHEN EXISTS (SELECT 1 FROM mcp_sponsor_invalid_bookings WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'Invalid or overlapping MCP sponsorship window');
END;

CREATE TRIGGER IF NOT EXISTS mcp_sponsor_validate_booking_update
AFTER UPDATE OF target_kind, target_key, tier, disclosure, status, checkout_provider,
  checkout_ref, starts_at, expires_at ON commercial_placements
WHEN EXISTS (SELECT 1 FROM mcp_sponsor_invalid_bookings WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'Invalid or overlapping MCP sponsorship window');
END;
