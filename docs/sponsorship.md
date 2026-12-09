# Sponsorship placements

HeyClaude labels sponsored placements and keeps them separate from organic
rankings and trust badges. The MCP directory shows one active sponsorship in
its configured date window. If two records qualify at once, the directory
shows neither.

The MCP page checks `/api/mcp-sponsor` for current placement data. Outbound
sponsor links carry `rel="sponsored"` and campaign attribution. The page
rechecks active placements while it is visible and clears expired placements.

The generated README accepts one optional sponsor entry in
`content/data/readme-sponsor.json`. Set the value to `null` to omit the mention.
A sponsor entry contains `name`, `campaign`, the `entrySlug` of an existing
MCP listing, and `expiresAt`, the agreed UTC end timestamp in ISO 8601 format.
Regenerate the README with `pnpm generate:readme`. Its GitHub link points to
the directory entry with a GitHub campaign source tag.

Record the maintainer responsible for removal when publishing the placement.
At expiry, generation omits the sponsor and the hourly README refresh checks
whether a removal PR is needed. The maintainer reviews and merges that PR,
then verifies the repository overview. For early removal, restore `null`
and regenerate the README in the same PR.

For sponsorship inquiries, use [the advertising page](https://heyclau.de/advertise).

## Campaign order

Confirm the sponsor's product, its existing MCP directory entry, the outbound
HTTPS URL, and the final text for the card and README. Record the start and end
timestamps in UTC, placement scope, invoice reference, reporting window, and
the agreed cancellation, rescheduling, and refund terms. Activate after final
copy approval and confirmed settlement. Store the provider and reconciled
receipt reference on the private placement record before activating it. Use the
canonical provider name and a stable settlement reference, such as a paid invoice ID.
If the same confirmation arrives again, look up the original placement using that
provider and reference. Keep the reference on the original record after expiry or
refund so it cannot activate a second placement.

At the end of the window, remove the README mention and verify that the MCP API
returns an empty slot. The recap covers the live dates, measured card views,
outbound clicks, and tagged visits from the README. Reporting depends on
available analytics coverage. Use the
[campaign reporting queries](umami-ops-runbook.md#campaign-reporting).

Commercial form leads stay in the private lead queue. The private
`listing_lead_delivery_receipts` table associates each new lead with the email
and Discord submission outcome. An accepted result records provider acceptance.
Missing, failed, or unconfigured delivery should be checked against the
provider before contacting the lead again.
