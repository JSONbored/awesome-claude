# Sponsorship placements

HeyClaude labels sponsored placements and keeps them separate from organic
rankings and trust badges. A sponsor is a company. It does not need a listing,
and it can link any number of its own listings in any category.

Up to four sponsors run at once. The site reads the current ones from
`/api/mcp-sponsor` and shows them, labeled, in these places:

- a band above the footer links of every page (logo, and one line of copy from
  tablet width up);
- a card beside each category page's heading on wide screens (logo and one
  line), and a single line of logos below it on narrower ones;
- a line of logos under the home page's opening section;
- a small block of logos under the contents list of each entry page.

A sponsor's own listings are pinned above their category's ranked list, at most
three per category across all sponsors, each with a Sponsored label and a
tinted border. Sponsors take turns in booking order. The ranked list below is
computed without reading a booking, and a pinned listing is left out of it so it
is not shown twice. Each linked listing also carries the label on its own page.

Outbound sponsor links carry `rel="sponsored"` and campaign attribution. Pages
recheck the bookings while they are visible and clear a placement when its
window ends. With no current booking, none of these places is drawn.

The sponsor page reads the same bookings to state how many of the four spots
are open. The rates and terms it quotes are the `SPONSOR_OFFER` constants in
`apps/web/src/lib/sponsor-lib.ts`.

The site prints no email address into a served page: a contact button writes it
in only when a visitor asks, and `check-release-pages.mjs` fails a build that
contains one.

## Booking record

A booking is one row of `commercial_placements` with `target_kind = 'entry'`,
`tier = 'sponsored'` and `disclosure = 'sponsored'`:

| Column                                | Value                                                                                                                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `target_key`                          | `sponsor:<company-slug>`                                                                                                                                                                                                           |
| `sponsor_entries`                     | JSON array of the sponsor's own listings as `category:slug`, or null                                                                                                                                                               |
| `sponsor_logo`                        | A wordmark in one colour on a transparent ground, `/sponsors/<name>.svg` (or `.png`, `.webp`), committed under `apps/web/public/sponsors/`. The site draws it in the page's ink, light or dark. Null sets the name in type instead |
| `campaign_slug`                       | One slug per booking, for example `<company>-2027-01`                                                                                                                                                                              |
| `sponsor_name`, `sponsor_description` | Approved name (100 characters) and one line of copy (240)                                                                                                                                                                          |
| `sponsor_url`                         | Direct HTTPS destination. A link with a referral or affiliate parameter is not shown                                                                                                                                               |
| `starts_at`, `expires_at`             | The agreed window in UTC                                                                                                                                                                                                           |
| `checkout_provider`, `checkout_ref`   | The settled receipt. The booking is hidden without both                                                                                                                                                                            |

The database refuses a booking with an invalid window or entry list, and one
that would put a fifth sponsor on the site at any moment of its window. The
same sponsor can hold a current booking and a queued renewal.

## README

The generated README reads `content/data/readme-sponsor.json`: `null`, one
sponsor, or a list of sponsors. Each has `name`, `campaign` and `expiresAt`
(the agreed UTC end, ISO 8601), plus either `entry` (`category:slug` of a
published listing, which the mention then links) or `url` (a direct HTTPS
link). Regenerate the README with `pnpm generate:readme`.

Record the maintainer responsible for removal when publishing the placement.
At expiry, generation omits that sponsor and the hourly README refresh checks
whether a removal PR is needed. The maintainer reviews and merges that PR,
then verifies the repository overview. For early removal, take the sponsor
out of the file and regenerate the README in the same PR.

For sponsorship inquiries, use [the advertising page](https://heyclau.de/advertise).

## Campaign order

Confirm the sponsor's product, any of its own listings to link, the outbound
HTTPS URL, and the final text for the site and README. Record the start and end
timestamps in UTC, placement scope, invoice reference, reporting window, and
the agreed cancellation, rescheduling, and refund terms. Activate after final
copy approval and confirmed settlement. Store the provider and reconciled
receipt reference on the private placement record before activating it. Use the
canonical provider name and a stable settlement reference, such as a paid invoice ID.
If the same confirmation arrives again, look up the original placement using that
provider and reference. Keep the reference on the original record after expiry or
refund so it cannot activate a second placement.

At the end of the window, remove the README mention and verify that the API no
longer returns the sponsor. The recap covers the live dates, measured views,
outbound clicks, and tagged visits from the README. Reporting depends on
available analytics coverage. Use the
[campaign reporting queries](umami-ops-runbook.md#campaign-reporting).

Commercial form leads stay in the private lead queue. The private
`listing_lead_delivery_receipts` table associates each new lead with the email
and Discord submission outcome. An accepted result records provider acceptance.
Missing, failed, or unconfigured delivery should be checked against the
provider before contacting the lead again.
