/**
 * Pure helpers for the /jobs board: role families read from titles, hiring
 * companies, and the fresh/earlier split. No React, no network, no clock
 * except the `now` callers pass, so the board's grouping is unit-tested.
 */

import { isFresh } from "@/lib/jobs-utils-lib";
import type { JobListing } from "@/types/registry";

export type RoleFamily = { id: string; label: string; pattern: RegExp };

/** A role can sit in several families ("Engineering Manager, Agents" is Agents and Leadership). */
export const ROLE_FAMILIES: RoleFamily[] = [
  { id: "agents", label: "Agents", pattern: /\b(agents?|agentic|multi-agent|orchestration)\b/i },
  {
    id: "forward-deployed",
    label: "Forward deployed",
    pattern: /\b(forward[- ]deployed|fde|solutions? (architect|engineer)|ai architect)\b/i,
  },
  {
    id: "applied-ai",
    label: "Applied AI",
    pattern: /\b(applied ai|ai engineer|llm|machine learning|ml engineer|research engineer)\b/i,
  },
  {
    id: "mcp",
    label: "Claude & MCP",
    pattern: /\b(claude|mcp|model context protocol|integrations?)\b/i,
  },
  {
    id: "evals",
    label: "Evals & quality",
    pattern: /\b(evals?|evaluation|quality|observability)\b/i,
  },
  {
    id: "devrel",
    label: "DevRel & DX",
    pattern: /\b(developer (relations|experience|advocate|education)|devrel|community engineer)\b/i,
  },
  { id: "product", label: "Product", pattern: /\b(product manager|product lead|pm)\b/i },
  {
    id: "leadership",
    label: "Leadership",
    pattern: /\b(manager|head of|director|vp|lead)\b/i,
  },
];

export function jobFamilies(title: string): string[] {
  return ROLE_FAMILIES.filter((family) => family.pattern.test(title)).map((family) => family.id);
}

export function familyCounts(jobs: Pick<JobListing, "title">[]) {
  return ROLE_FAMILIES.map((family) => ({
    id: family.id,
    label: family.label,
    count: jobs.filter((job) => family.pattern.test(job.title)).length,
  })).filter((family) => family.count > 0);
}

export function matchesFamily(job: Pick<JobListing, "title">, family: string): boolean {
  if (!family || family === "all") return true;
  const match = ROLE_FAMILIES.find((item) => item.id === family);
  return match ? match.pattern.test(job.title) : true;
}

/** Hiring companies, most open roles first, then by name. */
export function companyCounts(jobs: Pick<JobListing, "company">[]) {
  const counts = new Map<string, number>();
  for (const job of jobs) {
    if (!job.company) continue;
    counts.set(job.company, (counts.get(job.company) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([company, count]) => ({ company, count }))
    .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company));
}

export function splitByFreshness<T extends Pick<JobListing, "postedAt">>(
  jobs: T[],
  now = Date.now(),
) {
  const fresh: T[] = [];
  const earlier: T[] = [];
  for (const job of jobs) (isFresh(job.postedAt, now) ? fresh : earlier).push(job);
  return { fresh, earlier };
}

/** Newest verification timestamp on the board, for "verified <when>". */
export function latestVerifiedAt(jobs: Pick<JobListing, "lastVerifiedAt">[]): string {
  let latest = 0;
  for (const job of jobs) {
    const time = Date.parse(String(job.lastVerifiedAt ?? ""));
    if (Number.isFinite(time) && time > latest) latest = time;
  }
  return latest ? new Date(latest).toISOString() : "";
}

/** Labels the card already says another way (location badge, salary line). */
const REDUNDANT_CARD_LABELS = new Set(["Remote", "Compensation listed"]);

export function cardLabels(labels: string[] | undefined): string[] {
  return (labels ?? []).filter((label) => !REDUNDANT_CARD_LABELS.has(label));
}
