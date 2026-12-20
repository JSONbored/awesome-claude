import { definePlugin } from "nitro";

import { replayAnalytics } from "@/lib/analytics-relay.server";
import { getEnvString, runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { runStatusProbe, STATUS_PROBE_CRON } from "@/lib/status-probe.server";

type CloudflareScheduledPayload = {
  controller?: { cron?: string };
  env: unknown;
  context: unknown;
};

// Every ten minutes the Worker checks the public services and records the result for /status. Five small requests
// and a few D1 writes: waiting on them is not CPU time, so it fits Workers Free's 10 ms. The cron string must match
// wrangler.jsonc exactly.
export default definePlugin((nitroApp) => {
  nitroApp.hooks?.hook(
    "cloudflare:scheduled",
    async ({ controller, env, context }: CloudflareScheduledPayload) => {
      if (controller?.cron !== STATUS_PROBE_CRON) return;

      const request = new Request("https://heyclau.de/__scheduled/status-probe");
      await runWithCloudflareRuntime(request, env, context, async () => {
        try {
          await runStatusProbe();
        } catch (error) {
          console.error("[status-probe] run failed", error);
        }
        // Continue expiring queued events even if delivery is paused.
        if (getEnvString("UMAMI_RELAY", "UMAMI_RELAY_MODE")) {
          try {
            await replayAnalytics();
          } catch {
            console.error("[analytics] retry job failed");
          }
        }
      });
    },
  );
});
