# HeyClaude sponsorships

The 30-day package includes one labeled card on the MCP directory and one labeled
line in the generated GitHub README. Review the product, copy, destination, and
dates before issuing an invoice. Activate only after confirming settlement and
copy approval. Keep invoices, contacts, and payment receipts in the business
records. The directory's source and trust criteria govern editorial listings.

## Publish and expire a campaign

1. Apply the commercial placement migrations through the web deployment workflow.
2. Use a reviewed D1 placement with `target_kind = 'entry'`, the published
   `mcp:<slug>` target, `tier = 'sponsored'`, and `disclosure = 'sponsored'`.
   Set UTC ISO 8601 `starts_at` and `expires_at`, a unique campaign slug,
   approved name and description, and an HTTPS destination. Set `status = 'active'`
   when ready. The slot is visible only during the approved window. Overlap
   between two eligible entries hides the slot until the conflict is resolved.
3. Set `content/data/readme-sponsor.json` to an object with `name`, `campaign`,
   and `entrySlug`. Match the campaign slug and entry to the D1 row. Run
   `pnpm generate:readme` and publish through the normal PR flow. Record a
   removal task for the confirmed end date. The README is static, so its
   removal requires setting this file back to `null`, regenerating and merging.
4. Verify the MCP card and GitHub repository overview on desktop and mobile.
   Inspect `/api/mcp-sponsor` for the expected campaign and expiry. The browser
   rechecks active placements at most a minute apart while the page is visible.
   For an early stop, archive the placement and remove the README mention.
5. Check the tagged GitHub path into HeyClaude and the sponsored outbound event.
   Report MCP pageviews, `sponsorship_outbound_click` totals by campaign, and
   tagged GitHub traffic separately. Use the actual campaign period and record
   any missing measurement.

Set `VITE_HEYCLAUDE_SPONSORSHIP_EMAIL` at build time only when a monitored
sponsorship inbox is configured. The website lead form remains available
independently. Lead acknowledgments use the configured Resend sender or the
verified mail subdomain. Read the private lead queue for delivery follow-up.

## Payments

Use a USD invoice or approved hosted checkout for the first campaign. Record
its reference, net settlement and refund terms with the campaign. If the
merchant account qualifies, pilot USDC through a hosted provider with a
documented network, settlement currency and refund path. Confirm settlement
against the invoice and retain the provider receipt before activating the
placement. Treat optional crypto collection as an additional way to settle
the invoice. [Stripe stablecoin documentation](https://docs.stripe.com/payments/stablecoin-payments)
