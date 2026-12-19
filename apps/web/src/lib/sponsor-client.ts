import type { ActiveSponsor, SponsorResponse } from "@/lib/sponsor-lib";

const REFRESH_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

/** The value reported whenever no sponsor is confirmed; one array, so callers can compare by identity. */
export const NO_SPONSORS: ActiveSponsor[] = [];

/**
 * Keep `onSponsors` in step with the current bookings while the tab is visible.
 * Reports NO_SPONSORS as soon as a booking can no longer be confirmed, so a
 * placement never outlives its window. Returns a function that stops it.
 */
export function startSponsorRefresh(onSponsors: (sponsors: ActiveSponsor[]) => void) {
  let request: AbortController | undefined;
  let refreshTimer: number | undefined;
  let expiryTimer: number | undefined;

  function hidePlacement() {
    window.clearTimeout(expiryTimer);
    onSponsors(NO_SPONSORS);
  }

  // The first booking to end takes every placement down; a fresh read then
  // brings back the ones still running.
  function onExpiry() {
    hidePlacement();
    if (!request) void refresh();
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
      if (!response.ok) throw new Error(`Sponsor request returned ${response.status}`);

      const { serverTime, sponsors } = (await response.json()) as SponsorResponse;
      if (request !== controller) return;
      if (controller.signal.aborted) throw controller.signal.reason;

      const elapsed = performance.now() - requestedAt;
      const remainingFor = (sponsor: ActiveSponsor) =>
        Date.parse(sponsor.expiresAt) - serverTime - elapsed;
      const current = (Array.isArray(sponsors) ? sponsors : []).filter(
        (sponsor) => remainingFor(sponsor) > 0,
      );
      if (current.length === 0) {
        hidePlacement();
        return;
      }

      const remaining = Math.min(...current.map(remainingFor));
      window.clearTimeout(expiryTimer);
      onSponsors(current);
      // Confirmed placements can stay visible during revalidation until the
      // first campaign expires or a refresh fails.
      expiryTimer = window.setTimeout(
        onExpiry,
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
