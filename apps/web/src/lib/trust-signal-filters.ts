export const TRUST_SIGNAL_FILTERS = [
  "safety-notes",
  "privacy-notes",
  "source-backed",
  "trusted-package",
  "reviewed",
  "checksums",
] as const;

export type TrustSignalFilter = (typeof TRUST_SIGNAL_FILTERS)[number];

export function isBrowseTrustSignalFilter(value: string): value is TrustSignalFilter {
  return TRUST_SIGNAL_FILTERS.includes(value as TrustSignalFilter);
}
