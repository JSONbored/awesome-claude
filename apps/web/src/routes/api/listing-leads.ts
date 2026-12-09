import { createApiFileRoute } from "@/lib/api/file-route";

import { validateListingLeadPayload } from "@heyclaude/registry/commercial";

import { listingLeadBodySchema } from "@/lib/api/contracts";
import { apiError, apiJson, createApiHandler, type InferApiBody } from "@/lib/api/router";
import { logApiError, logApiInfo, logApiWarn, redactEmail } from "@/lib/api-logs";
import { getSiteDb } from "@/lib/db";
import { getEnvString } from "@/lib/cloudflare-env.server";
import { buildListingLeadAckEmail } from "@/lib/newsletter-emails";
import { DEFAULT_RESEND_FROM, submitResendEmail } from "@/lib/newsletter-send.server";
import { escapeDiscordMarkdown, sendDiscordMessage } from "@/lib/notify.server";
import { siteConfig } from "@/lib/site";

export const POST = createApiHandler(
  "listingLeads.create",
  async ({ request, body, requestId }) => {
    const payload = body as InferApiBody<typeof listingLeadBodySchema>;
    const report = validateListingLeadPayload(payload);
    if (!report.ok) {
      logApiWarn(request, "listing_leads.invalid_payload", {
        errors: report.errors,
      });
      return apiError("invalid_payload", 400, {
        requestId,
        details: { errors: report.errors },
      });
    }

    const db = getSiteDb();
    if (!db) {
      logApiError(request, "listing_leads.db_not_configured");
      return apiError("site_db_not_configured", 503, { requestId });
    }

    const data = report.data;
    const payloadJson = JSON.stringify({
      websiteUrl: data.websiteUrl,
      applyUrl: data.applyUrl,
      message: data.message,
    });

    try {
      const result = await db
        .prepare(
          `INSERT INTO listing_leads (
          kind,
          status,
          tier_interest,
          contact_name,
          contact_email,
          company_name,
          listing_title,
          website_url,
          apply_url,
          message,
          payload_json,
          created_at,
          updated_at
        ) SELECT ?1, 'new', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10,
          CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        WHERE NOT EXISTS (
          SELECT 1 FROM listing_leads
          WHERE contact_email = ?4 AND kind = ?1 AND tier_interest = ?2
            AND contact_name = ?3 AND company_name = ?5 AND listing_title = ?6
            AND payload_json = ?10 AND created_at >= datetime('now', '-5 minutes')
        ) RETURNING id`,
        )
        .bind(
          data.kind,
          data.tierInterest,
          data.contactName,
          data.contactEmail,
          data.companyName,
          data.listingTitle,
          data.websiteUrl,
          data.applyUrl,
          data.message,
          payloadJson,
        )
        .first<{ id: number }>();

      // A retry after a slow or lost response acknowledges the existing lead.
      if (!result) {
        logApiInfo(request, "listing_leads.retry_deduplicated", { kind: data.kind });
        return apiJson({ ok: true }, { headers: { "cache-control": "no-store" } });
      }

      logApiInfo(request, "listing_leads.created", {
        kind: data.kind,
        tier: data.tierInterest,
        email: redactEmail(data.contactEmail),
      });

      // The lead is already durable. Record provider responses for operator
      // follow-up without treating delivery trouble as a failed submission.
      const resendApiKey = getEnvString("RESEND_API_KEY");
      const discordWebhookUrl = getEnvString("DISCORD_WEBHOOK_URL");
      const ack = buildListingLeadAckEmail({
        siteUrl: siteConfig.url,
        contactName: data.contactName,
        listingTitle: data.listingTitle,
        kind: data.kind,
      });
      const tier = data.tierInterest ? ` (${data.tierInterest})` : "";
      const listingTitle = escapeDiscordMarkdown(data.listingTitle);
      const companyName = escapeDiscordMarkdown(data.companyName);
      const notifications = [
        {
          channel: "email",
          delivery: resendApiKey
            ? submitResendEmail({
                apiKey: resendApiKey,
                from: getEnvString("RESEND_FROM") || DEFAULT_RESEND_FROM,
                to: data.contactEmail,
                subject: ack.subject,
                html: ack.html,
                text: ack.text,
                idempotencyKey: `heyclaude/listing-lead/${result.id}`,
              })
            : undefined,
        },
        {
          channel: "discord",
          delivery: discordWebhookUrl
            ? sendDiscordMessage(
                discordWebhookUrl,
                `New ${data.kind} lead #${result.id}${tier}: **${listingTitle}** — ${companyName}`,
              )
            : undefined,
        },
      ];

      await Promise.all(
        notifications.map(async ({ channel, delivery }) => {
          const receipt = await delivery;
          const state = receipt ? (receipt.accepted ? "accepted" : "failed") : "unconfigured";
          if (state !== "accepted") {
            logApiWarn(request, "listing_leads.notification_failed", {
              channel,
              state,
              kind: data.kind,
            });
          }
          try {
            await db
              .prepare(
                `INSERT INTO listing_lead_delivery_receipts (lead_id, channel, state, provider_message_id)
                 VALUES (?1, ?2, ?3, ?4)`,
              )
              .bind(result.id, channel, state, receipt?.messageId ?? null)
              .run();
          } catch {
            logApiError(request, "listing_leads.receipt_failed", { channel, leadId: result.id });
          }
        }),
      );

      return apiJson({ ok: true }, { headers: { "cache-control": "no-store" } });
    } catch {
      logApiError(request, "listing_leads.insert_failed", {
        kind: data.kind,
        email: redactEmail(data.contactEmail),
      });
      return apiError("internal_error", 500, { requestId });
    }
  },
);

export const Route = createApiFileRoute("/api/listing-leads")({
  server: {
    handlers: {
      POST: async ({ request, params }) => POST(request, { params }),
    },
  },
});
