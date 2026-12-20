// Server-side AI-citation signal tap. Runs in the Worker `fetch` handler and writes
// two kinds of data points to a Cloudflare Workers Analytics Engine dataset:
//
//   • crawler — an AI bot fetched a page (leading indicator of being citable). The
//     `search`/`user` purposes are the high-signal "answering a live query" hits;
//     `train` is the slower, weaker signal.
//   • referral — a human landed from an AI assistant (server-side backstop for the
//     client-side umami event, so we still capture hits when JS is blocked).
//
// This is best-effort and fire-and-forget: writeDataPoint is synchronous and must
// never throw into the request path, so the whole thing is wrapped in try/catch and
// silently no-ops when the binding is absent (e.g. local dev without the dataset).

import { matchAiBot, matchAiReferrer } from "@/lib/ai-sources";
import { aiVisitRecorder, aiVisitSection } from "@/lib/ai-visits-lib";
import {
  __aiSignalsTestHooks,
  consumeReferralQuota,
  getDataset,
  isPageLikeRequest,
  isVerifiedCloudflareBot,
  normalizePath,
} from "@/lib/ai-signals-lib";

export { __aiSignalsTestHooks };

/**
 * Record AI crawler + AI-referral signals for a request. Safe to call on every request;
 * only matched requests write anything. Never throws.
 *
 * Two sinks, each optional: the Analytics Engine dataset (verified crawlers only), and
 * the daily counts in the site database (src/lib/ai-visits-lib.ts), which also keep a
 * crawler Cloudflare did not vouch for, marked as unverified.
 */
export function logAiSignals(request: Request, env: unknown, ctx?: unknown): void {
  try {
    const dataset = getDataset(env);
    const record = aiVisitRecorder(request, env, ctx);
    if (!dataset && !record) return;

    const matched = matchAiBot(request.headers.get("user-agent"));
    const verified = matched ? isVerifiedCloudflareBot(request) : false;
    if (matched) {
      record?.({
        kind: "crawler",
        operator: matched.operator,
        token: matched.token,
        purpose: matched.purpose,
        verified,
        section: aiVisitSection(request.url),
      });
    }
    if (matched && verified) {
      dataset?.writeDataPoint({
        blobs: [
          "crawler",
          matched.operator,
          matched.token,
          matched.purpose,
          normalizePath(request.url),
        ],
        doubles: [1],
        indexes: [matched.operator],
      });
      return;
    }

    if (!isPageLikeRequest(request)) return;

    const source = matchAiReferrer(request.headers.get("referer"));
    if (source && consumeReferralQuota(request, source)) {
      dataset?.writeDataPoint({
        blobs: ["referral", source, normalizePath(request.url)],
        doubles: [1],
        indexes: ["referral"],
      });
      if (!matched) {
        record?.({
          kind: "referral",
          operator: source,
          token: source,
          purpose: "referral",
          verified: false,
          section: aiVisitSection(request.url),
        });
      }
    }
  } catch {
    // Measurement must never break a response.
  }
}
