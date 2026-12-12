/**
 * Weekly brief email surface.
 *
 * Pure HTML/text newsletter builders live in `brief-email-lib.ts`. This module
 * re-exports that surface so existing `@/lib/brief-email` imports stay unchanged.
 */
export {
  MONTHS,
  FRESH_CARDS,
  escapeHtml,
  absolute,
  categoryLabel,
  shortDate,
  truncate,
  leadHtml,
  freshHtml,
  pickRowHtml,
  statsHtml,
  sponsorHtml,
  sponsorText,
  briefSubject,
  buildBriefEmail,
  type BriefPayload,
} from "@/lib/brief-email-lib";
