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
A sponsor entry contains `name`, `campaign`, and the `entrySlug` of an existing
MCP listing. Regenerate the README with `pnpm generate:readme`. Its GitHub link
points to the directory entry, with a GitHub campaign source tag.
At the end of the campaign, restore `null` and regenerate the README to remove
the mention.

For sponsorship inquiries, use [the advertising page](https://heyclau.de/advertise).

## Campaign order

Confirm the sponsor's product, its existing MCP directory entry, the outbound
HTTPS URL, and the final text for the card and README. Record the start and end
timestamps in UTC, placement scope, invoice reference, reporting window, and
the agreed cancellation, rescheduling, and refund terms. Activate after final
copy approval and confirmed settlement. Store the provider and reconciled
receipt reference on the private placement record before activating it.

At the end of the window, remove the README mention and verify that the MCP API
returns an empty slot. The recap covers the live dates, measured card views,
outbound clicks, and tagged visits from the README. Reporting depends on
available analytics coverage.

Commercial form leads stay in the private lead queue. The private
`listing_lead_delivery_receipts` table associates each new lead with the email
and Discord submission outcome. An accepted result records provider acceptance.
Missing, failed, or unconfigured delivery should be checked against the
provider before contacting the lead again.
