import type { McpSponsor, McpSponsorResponse } from "@/lib/mcp-sponsor-lib";

const REFRESH_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

export function startMcpSponsorRefresh(onPlacement: (sponsor: McpSponsor | null) => void) {
  let request: AbortController | undefined;
  let refreshTimer: number | undefined;
  let expiryTimer: number | undefined;

  function hidePlacement() {
    window.clearTimeout(expiryTimer);
    onPlacement(null);
  }

  function cancelRefresh() {
    const pending = request;
    request = undefined;
    pending?.abort();
    window.clearTimeout(refreshTimer);
  }

  function scheduleRefresh() {
    refreshTimer = window.setTimeout(() => void refresh(), REFRESH_MS);
  }

  async function refresh() {
    if (document.visibilityState === "hidden") return;

    const controller = new AbortController();
    request = controller;
    const requestedAt = performance.now();
    const requestTimer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/mcp-sponsor", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`MCP sponsorship request returned ${response.status}`);

      const { serverTime, sponsor } = (await response.json()) as McpSponsorResponse;
      if (request !== controller) return;
      if (controller.signal.aborted) throw controller.signal.reason;

      if (!sponsor) {
        hidePlacement();
        return;
      }

      const remaining =
        Date.parse(sponsor.expiresAt) - serverTime - (performance.now() - requestedAt);
      if (!Number.isFinite(remaining) || remaining <= 0) {
        hidePlacement();
        return;
      }

      window.clearTimeout(expiryTimer);
      onPlacement(sponsor);
      // The confirmed card can stay visible during revalidation until its
      // campaign expires or a refresh fails.
      expiryTimer = window.setTimeout(
        hidePlacement,
        Math.min(remaining, REFRESH_MS + REQUEST_TIMEOUT_MS),
      );
      if (remaining > REFRESH_MS) scheduleRefresh();
    } catch {
      if (request !== controller) return;
      hidePlacement();
      scheduleRefresh();
    } finally {
      window.clearTimeout(requestTimer);
      if (request === controller) request = undefined;
    }
  }

  const onVisibilityChange = () => {
    cancelRefresh();
    hidePlacement();
    void refresh();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  void refresh();
  return () => {
    cancelRefresh();
    window.clearTimeout(expiryTimer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
