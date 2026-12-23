import { outlineCard } from "@/data/browse-card";
import { cardAttribution } from "@/data/contributors";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildEntry } from "@/data/entry-normalize";
import { buildEntryPageContext } from "@/data/entry-page-context";
import {
  BRIEF_ISSUES,
  ENTRIES,
  REGISTRY_ENTRIES,
  WEEKLY_BRIEF,
} from "@/data/entries";
import { resolveClaimWebsiteUrl } from "@/lib/claim-website-url-lib";
import {
  isSafeContentPathPart,
  normalizeEntryDetailPayload,
} from "@/lib/content-artifact-lib";

const dataDir = join(process.cwd(), "apps/web/public/data");
const generatedDir = join(process.cwd(), "apps/web/src/generated");

for (const { category, slug } of REGISTRY_ENTRIES) {
  if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
    throw new Error(`Invalid entry path ${category}/${slug}`);
  }
  const raw = readFileSync(
    join(dataDir, "entries", category, `${slug}.json`),
    "utf8",
  );
  const entry = normalizeEntryDetailPayload(JSON.parse(raw));
  if (!entry || entry.category !== category || entry.slug !== slug) {
    throw new Error(`Missing detail data for ${category}/${slug}`);
  }
  const context = buildEntryPageContext(buildEntry(entry));
  const directory = join(dataDir, "entry-context", category);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, `${slug}.json`), JSON.stringify(context));
}

console.log(`Wrote ${REGISTRY_ENTRIES.length} entry page context files`);

const briefPreview = {
  latest: BRIEF_ISSUES[0] ?? null,
  newEntries: WEEKLY_BRIEF.newEntries,
  trustedInstalls: WEEKLY_BRIEF.trustedInstalls,
  sourceBackedPicks: WEEKLY_BRIEF.sourceBackedPicks,
};
writeFileSync(
  join(generatedDir, "brief-preview.json"),
  JSON.stringify(briefPreview),
);

const claimIndex = ENTRIES.map((entry) => ({
  category: entry.category,
  slug: entry.slug,
  title: entry.title,
  author: entry.author,
  brandName: entry.brandName,
  websiteUrl: resolveClaimWebsiteUrl(entry, {}),
}));
writeFileSync(join(dataDir, "claim-index.json"), JSON.stringify(claimIndex));

writeFileSync(
  join(generatedDir, "browse-cards.json"),
  JSON.stringify({
    entries: ENTRIES.map(outlineCard),
    attribution: cardAttribution(ENTRIES),
  }),
);
