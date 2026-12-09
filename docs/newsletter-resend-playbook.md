# Resend Newsletter Playbook

GitHub Actions generates the Weekly Brief draft. The site Worker emails a
maintainer preview, and a signed approval schedules the issue for Resend.

## Architecture

- **Templates:** `apps/web/src/lib/newsletter-emails.ts` — a single design-system
  token source (light-mode `styles.css` palette, Space Grotesk + DM Sans, citron
  accent). Builders: `buildNewsletterConfirmEmail`, `buildWelcomeEmail`,
  `buildBriefEmail`. No tracking pixels.
- **Confirm (double opt-in):** `api/newsletter/subscribe` emails a signed
  (HMAC) confirm link; `api/public/newsletter/confirm` verifies it (POST, rate
  limited, 8 KB body cap) and adds the contact to the Resend audience. Token
  replay is best-effort de-duped in an in-memory `Map` within a single Worker
  isolate (not durable across isolates); true idempotency comes from Resend's
  contact-create duplicate handling (HTTP 409).
- **Welcome:** sent transactionally on first-time confirm.
- **Weekly Brief:** the Worker previews the latest draft on its six-hour cron
  and sends approved issues at the scheduled Sunday 16:00 UTC slot. Preview
  retries end 18 hours after draft generation. Review the signed preview before
  approving it.
- **Preview receipt:** `brief_preview_receipts` stores the Resend message ID and
  acceptance time. Check that ID in Resend for inbox delivery status.
- **Delivery receipt:** the Worker saves the Resend draft ID before requesting
  delivery and records a sent issue when Resend confirms it. If a delivery
  needs review, check the recorded broadcast in Resend before retrying.
- **Insights:** client `umami.track('newsletter-subscribe')`; server
  `brief-sent`; optional Resend webhook (`api/newsletter/webhook`,
  svix-verified) → Discord and/or umami for delivered/click/bounce. Open tracking
  stays **off** (honors the "no tracking pixels" promise); clicks via Resend's
  click subdomain.

## Required Worker secrets

`RESEND_API_KEY`, `RESEND_SEGMENT_ID` (the audience/segment), `RESEND_FROM` (a
Resend-**verified** sender, e.g. `HeyClaude <newsletter@mail.heyclau.de>` — the
apex `heyclau.de` is not verified), `NEWSLETTER_CONFIRM_SECRET` (random 32+
chars), and `BRIEF_REVIEW_EMAIL` for signed previews.
Optional: `RESEND_WEBHOOK_SECRET` + `DISCORD_WEBHOOK_URL` for the
subscriber webhook; `UMAMI_UPSTREAM_URL` for the analytics proxy origin.

## Policy

- Schedule one reviewed issue per week when there is enough new content.
- Keep preference + unsubscribe handling inside Resend (the broadcast injects
  `{{{RESEND_UNSUBSCRIBE_URL}}}`).
- No PII in analytics event data.
- A WAF custom rule exempts `/api/public/newsletter/confirm` from the
  non-JSON-POST block (the confirm page is an HTML form post).

## Attribution

- Audience sends tag HeyClaude links with `utm_source=newsletter`,
  `utm_medium=email`, and `utm_campaign=weekly-brief-YYYY-MM-DD` using the
  issue date. The maintainer review and its approval link carry no campaign
  tags.
- Drafts include up to three curated, free roles from the verified public jobs
  board. The newsletter and archive link to their HeyClaude detail pages.

## Future (not built)

- Resend Email Workers for inbound flows (claim/update routing) — Resend stays
  the subscriber/sending/deliverability system of record.
