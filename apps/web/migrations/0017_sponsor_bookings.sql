-- A sponsor booking is a company, not one MCP listing. It may link any number
-- of its directory entries (`sponsor_entries`, a JSON array of `category:slug`)
-- and may carry a logo served from this site. Several bookings can run at once.
ALTER TABLE commercial_placements ADD COLUMN sponsor_entries TEXT;
ALTER TABLE commercial_placements ADD COLUMN sponsor_logo TEXT;

DROP TRIGGER IF EXISTS mcp_sponsor_validate_booking_insert;
DROP TRIGGER IF EXISTS mcp_sponsor_validate_booking_update;
DROP VIEW IF EXISTS mcp_sponsor_invalid_bookings;

-- Settled sponsor bookings that are malformed, or that would put more than four
-- sponsors on the site at one moment. Keep the limit equal to SPONSOR_SPOTS in
-- apps/web/src/lib/sponsor-lib.ts.
CREATE VIEW IF NOT EXISTS sponsor_invalid_bookings AS
WITH bookings AS (
  SELECT id, sponsor_entries,
    julianday(starts_at) AS starts_on, julianday(expires_at) AS expires_on
  FROM commercial_placements
  WHERE target_kind = 'entry'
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
   OR (booking.sponsor_entries IS NOT NULL
       AND (NOT json_valid(booking.sponsor_entries)
            OR json_type(booking.sponsor_entries) <> 'array'))
   OR EXISTS (
     SELECT 1 FROM bookings AS point
     WHERE point.starts_on >= booking.starts_on
       AND point.starts_on < booking.expires_on
       AND (
         SELECT count(*) FROM bookings AS other
         WHERE other.starts_on <= point.starts_on
           AND other.expires_on > point.starts_on
       ) > 4
   );

CREATE TRIGGER IF NOT EXISTS sponsor_validate_booking_insert
AFTER INSERT ON commercial_placements
WHEN EXISTS (SELECT 1 FROM sponsor_invalid_bookings WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'Invalid sponsor booking or no open spot in that window');
END;

CREATE TRIGGER IF NOT EXISTS sponsor_validate_booking_update
AFTER UPDATE OF target_kind, target_key, tier, disclosure, status, checkout_provider,
  checkout_ref, starts_at, expires_at, sponsor_entries ON commercial_placements
WHEN EXISTS (SELECT 1 FROM sponsor_invalid_bookings WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'Invalid sponsor booking or no open spot in that window');
END;

-- One active row per target still holds for jobs. A sponsor may hold a current
-- booking and a queued renewal at once; the window check above bounds those.
DROP INDEX IF EXISTS idx_commercial_placements_target_active;
CREATE UNIQUE INDEX IF NOT EXISTS idx_commercial_placements_target_active
  ON commercial_placements (target_kind, target_key, status)
  WHERE status = 'active'
    AND NOT (target_kind = 'entry' AND tier = 'sponsored');
