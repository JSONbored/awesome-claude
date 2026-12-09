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
