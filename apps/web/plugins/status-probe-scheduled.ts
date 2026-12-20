import { definePlugin } from "nitro";

import { getEnvString, runWithCloudflareRuntime } from "@/lib/cloudflare-env.server";
import { dispatchStatusProbe, STATUS_PROBE_CRON } from "@/lib/status-dispatch.server";

type CloudflareScheduledPayload = {
  controller?: { cron?: string };
  env: unknown;
  context: unknown;
};

// Every ten minutes the Worker asks GitHub to run the status probe (.github/workflows/status-probe.yml): one small
// request, far inside Workers Free's 10 ms of CPU. Without STATUS_PROBE_GITHUB_TOKEN it does nothing. The cron string
// must match wrangler.jsonc exactly.
export default definePlugin((nitroApp) => {
  nitroApp.hooks?.hook(
    "cloudflare:scheduled",
    async ({ controller, env, context }: CloudflareScheduledPayload) => {
      if (controller?.cron !== STATUS_PROBE_CRON) return;

      const request = new Request("https://heyclau.de/__scheduled/status-probe");
      await runWithCloudflareRuntime(request, env, context, async () => {
        const result = await dispatchStatusProbe(getEnvString("STATUS_PROBE_GITHUB_TOKEN"));
        if (result !== "dispatched") console.error(`[status-probe] not started: ${result}`);
      });
    },
  );
});
