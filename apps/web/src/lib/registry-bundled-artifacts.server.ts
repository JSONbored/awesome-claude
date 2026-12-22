// The registry-wide artifacts the Worker's dynamic routes and MCP tools read on almost every call, bundled into the
// Worker and parsed while it starts. A fresh isolate otherwise parsed them inside its first request that needed one
// (6-8 ms each locally, more in production) and then built the search ranking's per-entry text (about 25 ms), and
// Workers Free stop a request at 10 ms of CPU: on a low-traffic site most requests land on a fresh isolate, so the
// search, plan and related tools were stopped about one call in ten. Startup allows 1 s, and the four together cost
// about 14 MB of each isolate's 128 MB.
//
// They hold the same values as the files the static assets serve (the prebuild writes both), in ASCII, because one
// other character would double what the text takes in memory. They are imported as text so the type-checker never
// reads megabytes of JSON, and parsed once here.
import directoryIndex from "@/generated/bundled/directory-index.json?raw";
import registryManifest from "@/generated/bundled/registry-manifest.json?raw";
import relationGraph from "@/generated/bundled/relation-graph.json?raw";
import searchIndex from "@/generated/bundled/search-index.json?raw";

import { primeSharedJsonArtifacts, type DirectoryEntry } from "@/lib/content.server";
import { prepareDuplicateEntries } from "@/lib/submission-preflight-lib";

const BUNDLED_TEXT: Readonly<Record<string, string>> = {
  "directory-index.json": directoryIndex,
  "registry-manifest.json": registryManifest,
  "relation-graph.json": relationGraph,
  "search-index.json": searchIndex,
};

/** Parse the bundled artifacts into the shared cache; returns how many it primed. */
export function primeBundledRegistryArtifacts(): number {
  const parsed: Record<string, unknown> = {};
  for (const [fileName, text] of Object.entries(BUNDLED_TEXT)) {
    try {
      parsed[fileName] = JSON.parse(text);
    } catch {
      // A file this build could not parse is left to the request path, which reads the static asset.
    }
  }
  const primed = primeSharedJsonArtifacts(parsed);
  const directory = parsed["directory-index.json"] as { entries?: DirectoryEntry[] } | undefined;
  if (primed && Array.isArray(directory?.entries)) prepareDuplicateEntries(directory.entries);
  return primed;
}
