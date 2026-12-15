import { cache } from "react";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { renderEntryLlms } from "@heyclaude/registry";
import type {
  ArtifactManifestV2,
  CategorySummary,
  ContentEntry,
  DirectoryEntry,
  RegistryTrustReport,
  SearchDocument,
} from "@heyclaude/registry";

import { getCloudflareBinding } from "@/lib/cloudflare-env.server";
import {
  buildAssetsDataRequestUrl,
  loadJsonFromAssetsBinding,
  loadTextFromAssetsBinding,
  readLocalDataFileFromPaths,
  readLocalJsonDataFileWithRetry,
} from "@/lib/content-loader-lib";
import {
  DATA_ORIGIN,
  isSafeContentPathPart,
  localDataFilePaths,
  normalizeEntryDetailPayload,
  normalizeRegistryEntries,
  safeDataArtifactPath,
} from "@/lib/content-artifact-lib";
import {
  buildCategorySummaries,
  createResettablePromiseCache,
  entryDetailCacheKey,
  MAX_ENTRY_DETAIL_CACHE_SIZE,
  pruneEntryDetailCache,
  sortRecentDirectoryEntries,
} from "@/lib/content-query-lib";
import { categoryDescriptions, categoryLabels, siteConfig } from "@/lib/site";
import { applySourceRepoSignal, type SourceRepoSignalState } from "@/lib/source-repo-signals-lib";
import {
  applySourceRepoSignalToEntry,
  applySourceRepoSignals,
  readSourceRepoSignalState,
} from "@/lib/source-repo-signals.server";

export type { CategorySummary, ContentEntry, DirectoryEntry };
export {
  isSafeContentPathPart,
  normalizeEntryDetailPayload,
  normalizeRegistryEntries,
} from "@/lib/content-artifact-lib";

const entryDetailPromises = new Map<string, Promise<ContentEntry | null>>();

type EntryDetailPayload = {
  schemaVersion?: number;
  entry?: ContentEntry;
  trustSignals?: ContentEntry["trustSignals"];
};

async function readLocalDataFile(fileName: string) {
  return readLocalDataFileFromPaths(localDataFilePaths(fileName), readFile);
}

async function readLocalJsonDataFile<T>(fileName: string): Promise<T> {
  return readLocalJsonDataFileWithRetry<T>(fileName, localDataFilePaths(fileName), readFile, sleep);
}

type AssetsBinding = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

function getAssetsBinding() {
  return getCloudflareBinding<AssetsBinding>("ASSETS");
}

async function readJsonDataFile<T>(safePath: string): Promise<T> {
  // In the Worker the artifacts are static assets: read them there first, since the local-file attempt only fails
  // (and waits between its retries) where no build output is on disk. Node (dev, tests, the prerender) has no ASSETS
  // binding and reads the local build output as before.
  const assets = getAssetsBinding();
  if (!assets) {
    try {
      return await readLocalJsonDataFile<T>(safePath);
    } catch {
      throw new Error(`Static ASSETS binding is not available for ${safePath}`);
    }
  }
  const url = buildAssetsDataRequestUrl(DATA_ORIGIN, safePath);
  try {
    return await loadJsonFromAssetsBinding<T>(assets, url);
  } catch (error) {
    try {
      return await readLocalJsonDataFile<T>(safePath);
    } catch {
      throw new Error(
        `Failed to load ${safePath} asset (${error instanceof Error ? error.message : "unknown"})`,
      );
    }
  }
}

// The registry-wide artifacts are 1-3 MB of JSON each. Parsing one costs more CPU than Workers Free allows a request
// (10 ms), which an isolate tolerates only now and then, so each is parsed once per isolate and the parsed value is
// shared by every reader: the pages, /api/registry and the MCP server (whose tools read them on every call). Readers
// never mutate these values (the search ranking keeps its prepared text in a WeakMap). A failed load is not kept.
const SHARED_JSON_ARTIFACTS = new Set([
  "directory-index.json",
  "feeds/index.json",
  "registry-manifest.json",
  "registry-trust-report.json",
  "relation-graph.json",
  "search-index.json",
  "submission-spec.json",
]);
const sharedJsonArtifacts = new Map<string, Promise<unknown>>();

/**
 * Hand the shared cache values parsed while the Worker started
 * (src/lib/registry-bundled-artifacts.server.ts), so no request parses them.
 * Only a registry-wide artifact is taken, and one already loaded is kept.
 */
export function primeSharedJsonArtifacts(values: Readonly<Record<string, unknown>>) {
  let primed = 0;
  for (const [fileName, value] of Object.entries(values)) {
    const safePath = safeDataArtifactPath(fileName);
    if (!SHARED_JSON_ARTIFACTS.has(safePath) || sharedJsonArtifacts.has(safePath)) continue;
    sharedJsonArtifacts.set(safePath, Promise.resolve(value));
    primed += 1;
  }
  return primed;
}

export function isSharedJsonArtifact(fileName: string) {
  return SHARED_JSON_ARTIFACTS.has(safeDataArtifactPath(fileName));
}

export async function loadJsonDataFile<T>(fileName: string): Promise<T> {
  const safePath = safeDataArtifactPath(fileName);
  if (!SHARED_JSON_ARTIFACTS.has(safePath)) return readJsonDataFile<T>(safePath);
  let promise = sharedJsonArtifacts.get(safePath);
  if (!promise) {
    promise = readJsonDataFile<T>(safePath);
    sharedJsonArtifacts.set(safePath, promise);
    promise.catch(() => {
      if (sharedJsonArtifacts.get(safePath) === promise) sharedJsonArtifacts.delete(safePath);
    });
  }
  return promise as Promise<T>;
}

export async function loadTextDataFile(fileName: string): Promise<string> {
  const safePath = safeDataArtifactPath(fileName);
  try {
    return await readLocalDataFile(safePath);
  } catch {
    const assets = getCloudflareBinding<{
      fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    }>("ASSETS");
    if (!assets) {
      throw new Error(`Static ASSETS binding is not available for ${safePath}`);
    }
    const url = buildAssetsDataRequestUrl(DATA_ORIGIN, safePath);
    try {
      return await loadTextFromAssetsBinding(assets, url);
    } catch (error) {
      throw new Error(
        `Failed to load ${safePath} asset (${error instanceof Error ? error.message : "unknown"})`,
      );
    }
  }
}

// Persist the directory index across requests in a single-flight cache that
// heals after a transient load failure (see createResettablePromiseCache); a
// plain `??=` singleton would pin the first rejected promise forever and take
// down every directory-backed surface for the isolate's lifetime. `cache()`
// layers per-request deduplication on top.
const loadDirectoryIndexOnce = createResettablePromiseCache((): Promise<DirectoryEntry[]> =>
  loadJsonDataFile<import("@heyclaude/registry").RegistryEnvelope<DirectoryEntry>>(
    "directory-index.json",
  ).then(normalizeRegistryEntries),
);

const loadDirectoryIndex = cache(loadDirectoryIndexOnce);

// Kept for the isolate's life like the directory index: React's cache() outside a render keeps nothing, so every
// /api/registry/search query fetched and parsed the 2.3 MB index again.
const loadSearchIndex = createResettablePromiseCache((): Promise<SearchDocument[]> =>
  loadJsonDataFile<import("@heyclaude/registry").RegistryEnvelope<SearchDocument>>(
    "search-index.json",
  ).then(normalizeRegistryEntries),
);

async function loadEntryDetail(category: string, slug: string) {
  if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
    return null;
  }

  const key = entryDetailCacheKey(category, slug);
  let promise = entryDetailPromises.get(key);
  if (!promise) {
    promise = loadJsonDataFile<EntryDetailPayload>(`entries/${category}/${slug}.json`)
      .then((payload) => {
        const entry = normalizeEntryDetailPayload(payload);
        if (!entry) entryDetailPromises.delete(key);
        return entry;
      })
      .catch(() => {
        entryDetailPromises.delete(key);
        return null;
      });
    pruneEntryDetailCache(entryDetailPromises, MAX_ENTRY_DETAIL_CACHE_SIZE);
    entryDetailPromises.set(key, promise);
  }

  return promise;
}

export async function getAllEntries(): Promise<ContentEntry[]> {
  const directoryEntries = await loadDirectoryIndex();
  const details = await Promise.all(
    directoryEntries.map((entry) => loadEntryDetail(entry.category, entry.slug)),
  );
  return applySourceRepoSignals(details.filter((entry): entry is ContentEntry => Boolean(entry)));
}

export async function getDirectoryEntries({
  includeRepoSignals = true,
}: { includeRepoSignals?: boolean } = {}): Promise<DirectoryEntry[]> {
  const entries = await loadDirectoryIndex();
  return includeRepoSignals ? applySourceRepoSignals(entries) : entries;
}

export async function getEntry(category: string, slug: string) {
  return applySourceRepoSignalToEntry(await loadEntryDetail(category, slug));
}

export const getEntryLlmsText = cache(async (category: string, slug: string) => {
  if (!isSafeContentPathPart(category) || !isSafeContentPathPart(slug)) {
    return null;
  }

  const entry = await getEntry(category, slug);
  return entry ? renderEntryLlms(entry) : null;
});

export const getRegistryManifest = cache(async () => {
  return loadJsonDataFile<ArtifactManifestV2>("registry-manifest.json");
});

export const getRegistryChangelog = cache(async () => {
  return loadJsonDataFile<{
    schemaVersion: number;
    kind: "registry-changelog";
    generatedAt: string;
    count: number;
    signature?: string;
    entries: Array<{
      key: string;
      type: "added" | "updated" | "removed";
      category: string;
      slug: string;
      title: string;
      dateAdded: string;
      canonicalUrl: string;
      artifactHash: string;
    }>;
  }>("registry-changelog.json");
});

export const getContentQualityReport = cache(async () => {
  return loadJsonDataFile<{
    schemaVersion: number;
    kind: "content-quality-report";
    generatedAt: string;
    count: number;
    summary: {
      averageScore: number;
      noExternalSourceCount: number;
      firstPartyEditorialCount: number;
      unprovenancedSourceCount: number;
      missingSeoCount: number;
      duplicateBodyGroupCount: number;
    };
    categoryBreakdown: Record<
      string,
      { count: number; averageScore: number; warningCount: number }
    >;
    entries: Array<{
      key: string;
      category: string;
      slug: string;
      title: string;
      scores: { total: number };
      warnings: string[];
    }>;
  }>("content-quality-report.json");
});

export const getRegistryTrustReport = cache(async () => {
  return loadJsonDataFile<RegistryTrustReport>("registry-trust-report.json");
});

// The search API ranks the parsed index itself: its documents are the shared artifact (primed while the Worker starts,
// src/lib/registry-bundled-artifacts.server.ts) whose prepared search text the ranking (@heyclaude/mcp/search-ranking)
// keeps per document, so a query pays only for its own matching. Source-repo signals change no field the filters,
// facets or ranking read, so they are applied to the page the API returns, from a signal state read from D1 once a
// window (the window /api/registry/search already caches its answers for). Applying them to every document made a
// new object per document each window, and the ranking rebuilt every document's search text on that window's first
// query: 127 ms of CPU against the 10 ms Workers Free allow.
const SEARCH_SIGNAL_TTL_MS = 5 * 60 * 1000;
let searchSignalWindow: { since: number; state: Promise<SourceRepoSignalState> } | undefined;

export async function getSearchIndex(): Promise<SearchDocument[]> {
  return loadSearchIndex();
}

export async function applySearchSourceRepoSignals<T extends SearchDocument>(
  page: readonly T[],
  now = Date.now(),
): Promise<T[]> {
  if (!page.length) return [];
  if (!searchSignalWindow || now - searchSignalWindow.since > SEARCH_SIGNAL_TTL_MS) {
    const state = loadSearchIndex().then((index) => readSourceRepoSignalState(index));
    const window = { since: now, state };
    searchSignalWindow = window;
    state.catch(() => {
      if (searchSignalWindow === window) searchSignalWindow = undefined;
    });
  }
  const state = await searchSignalWindow.state;
  return page.map((entry) => applySourceRepoSignal(entry, state));
}

export async function getEntriesByCategory(category: string) {
  const entries = (await loadDirectoryIndex()).filter((entry) => entry.category === category);
  const details = await Promise.all(entries.map((entry) => getEntry(entry.category, entry.slug)));
  return details.filter((entry): entry is ContentEntry => Boolean(entry));
}

export async function getDirectoryEntriesByCategory(category: string) {
  const entries = await getDirectoryEntries();
  return entries.filter((entry) => entry.category === category);
}

export const getCategorySummaries = cache(async (): Promise<CategorySummary[]> => {
  const entries = await loadDirectoryIndex();
  return buildCategorySummaries(
    entries,
    siteConfig.categoryOrder,
    categoryLabels,
    categoryDescriptions,
  );
});

export async function getRecentEntries() {
  const entries = await getDirectoryEntries();
  return sortRecentDirectoryEntries(entries);
}
