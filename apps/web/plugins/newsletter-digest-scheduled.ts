import { definePlugin } from "nitro";

import { runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { sendDueBriefs, sendFreshBriefDraftPreview } from "@/lib/brief-send.server";

// The Worker's only crons. Every 6 hours, and at the Sunday 16:00 UTC Weekly Brief slot, it emails the maintainer a
// preview of a recent draft without a provider receipt and sends any approved brief whose scheduled time has arrived. Both
// read a few D1 rows and use the Worker's Resend and signing secrets, so they fit Workers Free's 10 ms of CPU. The
// registry-wide jobs (source-repo signals, IndexNow, the Friday draft) run in GitHub Actions
// (.github/workflows/scheduled-jobs.yml). Each cron string must match wrangler.jsonc exactly.
const SEND_CRONS = new Set(["17 */6 * * *", "0 16 * * SUN"]);

type CloudflareScheduledPayload = {
  controller?: { cron?: string };
  env: unknown;
  context: unknown;
};

/**
 * The Weekly Brief pipeline — the single weekly newsletter send. Inert until configured + a brief is approved —
 * nothing reaches the audience automatically.
 */
export default definePlugin((nitroApp) => {
  nitroApp.hooks?.hook(
    "cloudflare:scheduled",
    async ({ controller, env, context }: CloudflareScheduledPayload) => {
      if (!controller?.cron || !SEND_CRONS.has(controller.cron)) return;

      const request = new Request("https://heyclau.de/__scheduled/brief-send");
      await runWithCloudflareRuntime(request, env, context, async () => {
        try {
          await sendFreshBriefDraftPreview();
        } catch (error) {
          console.error("[brief-preview] preview failed", error);
        }
        try {
          await sendDueBriefs();
        } catch (error) {
          console.error("[brief-send] scheduled send failed", error);
        }
      });
    },
  );
});
