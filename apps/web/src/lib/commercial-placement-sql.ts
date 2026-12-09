// A maintainer records the provider and settled receipt before activating a
// placement. Keep those fields private and use them only to qualify the row.
export const SETTLED_PLACEMENT_SQL = `
  placement.status = 'active'
  AND trim(coalesce(placement.checkout_provider, '')) <> ''
  AND trim(coalesce(placement.checkout_ref, '')) <> ''`;

export const CURRENT_JOB_PLACEMENT_SQL = `
  placement.target_kind = 'job'
  AND ${SETTLED_PLACEMENT_SQL}
  AND julianday(placement.starts_at) <= julianday('now')
  AND julianday(placement.expires_at) > julianday('now')`;

export const CURRENT_JOB_PLACEMENT_FOR_LISTING_SQL = `
  placement.target_key = jobs_listings.slug
  AND placement.tier = jobs_listings.tier
  AND ${CURRENT_JOB_PLACEMENT_SQL}`;

export const JOB_PUBLIC_PAYMENT_GATE_SQL = `
  (jobs_listings.tier = 'free' OR EXISTS (
    SELECT 1
    FROM commercial_placements AS placement
    WHERE ${CURRENT_JOB_PLACEMENT_FOR_LISTING_SQL}
  ))`;
