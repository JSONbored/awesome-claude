# Umami Ops Runbook

Umami is non-blocking website analytics. HeyClaude should keep working when
Umami ingestion is slow or unavailable.

## Verify the collector

The public browser collector is `https://heyclau.de/u/api/send`. It forwards
requests to the configured Umami service. Use the existing site's website ID
and a unique test tag for each check.

```bash
test_tag="collector-check-$(date -u +%Y%m%dT%H%M%SZ)"
jq -cn --arg website "$UMAMI_WEBSITE_ID" --arg tag "$test_tag" '
  {type: "event", payload: {
    website: $website, hostname: "heyclau.de", language: "en-US",
    screen: "1440x900", url: ("/mcp?utm_source=ops&utm_medium=verification&utm_campaign=" + $tag),
    title: "HeyClaude", name: "ops_check", data: {check: $tag}
  }}' |
  curl --fail-with-body --silent --show-error --max-time 12 \
    -H 'Origin: https://heyclau.de' \
    -H 'Content-Type: application/json' \
    --data-binary @- https://heyclau.de/u/api/send
```

Confirm the tagged event in Umami. The HTTP response measures collector
acceptance. A matching report entry verifies persistence. If the collector
fails, check the configured upstream DNS and service, then review the
deployment logs, database connectivity, and migration state. Once service is
restored, record the last confirmed sample before the outage and the first one
after it. Exclude verification events from sponsor reports.

## Campaign reporting

Use the authenticated Umami API base and a token authorized to read the website.
The calls below use the endpoints in the
[Umami API reference](https://docs.umami.is/docs/api/common-endpoints).
Set `UMAMI_API_BASE` to the analytics API root, including `/api` for a self-hosted
instance. Use UTC Unix milliseconds for `START_MS` and `END_MS` and set
`CAMPAIGN` to the approved campaign slug.

```bash
umami_get() {
  local endpoint="$1"
  shift
  printf 'Authorization: Bearer %s\n' "$UMAMI_READ_TOKEN" |
    curl --fail-with-body --silent --show-error --max-time 20 --get \
      --header @- "$UMAMI_API_BASE/websites/$UMAMI_WEBSITE_ID/$endpoint" \
      --data-urlencode "startAt=$START_MS" \
      --data-urlencode "endAt=$END_MS" "$@"
}

# Site views for the reporting window. The sponsor band is on every page.
umami_get stats

# Website visits attributed to the sponsored README link.
umami_get stats --data-urlencode 'utmSource=github' \
  --data-urlencode 'utmMedium=sponsorship' --data-urlencode "utmCampaign=$CAMPAIGN"

# Impressions and outbound clicks across the site, grouped by campaign and
# then by placement (footer, page, listing, entry, brief).
for event_name in sponsorship_impression sponsorship_outbound_click; do
  for property in campaign placement; do
    umami_get event-data/values --data-urlencode "eventName=$event_name" \
      --data-urlencode "propertyName=$property"
  done
done

# Employer apply clicks for one listing. Use the count for the "apply" value.
umami_get event-data/values --data-urlencode 'eventName=jobs_detail_egress_click' \
  --data-urlencode "path=/jobs/$JOB_SLUG" --data-urlencode 'propertyName=destination'
```

For each sponsor event, use the row whose campaign value matches
`CAMPAIGN`. The impression counts exposure to a placement. The click counts the
outbound sponsor action. With several sponsors running, the placement rows
cover all of them; filter one campaign in the Umami event view to split them. Report attributed website visits from the README and
GitHub's repository or popular-path views as distinct metrics.
[GitHub Traffic](https://docs.github.com/en/rest/metrics/traffic) aggregates
repository and path activity without measuring impressions of the README
embedded in the repository overview.

`advertise_page_submit_click` with `planId=sponsored` measures form submission
attempts. Use the private listing leads queue for the count of received
sponsorship inquiries.

Include the reporting dates and any verified coverage gaps. Report known
missing data as unavailable. Pair measured apply clicks with the employer's
feedback on applications if the employer supplies it.
