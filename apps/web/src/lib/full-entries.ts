import * as React from "react";
import { resolveCompareParam } from "@/lib/compare-selection";
import { readEntryCards, readNamedEntries } from "@/lib/directory-navigation";
import { entryNames, entryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

/** The texts that outlineCard() leaves out, and two that no list has. */
const TEXTS = [
  "safetyNotes",
  "privacyNotes",
  "prerequisites",
  "usageSnippet",
  "configSnippet",
  "fullCopy",
  "harnessVariants",
  "copySnippet",
  "scriptBody",
] as const;

const texts = new Map<string, Partial<Entry>>();
const reading = new Map<string, Promise<void>>();

/** Reads an entry's own file once. A failure is not kept, so the next look tries again. */
function readTexts(ref: string) {
  const known = reading.get(ref);
  if (known) return known;
  const started = readEntryCards([ref]).then((found) => {
    const entry = found?.[0];
    if (!entry) {
      reading.delete(ref);
      return;
    }
    texts.set(ref, Object.fromEntries(TEXTS.map((field) => [field, entry[field]])));
  });
  reading.set(ref, started);
  return started;
}

function withTexts(entry: Entry): Entry {
  const found = entry.outline && texts.get(entryRef(entry));
  // The risk is worked out anew, as the texts can hold a command that the list did not know.
  return found ? { ...entry, ...found, outline: undefined, risk: undefined } : entry;
}

/**
 * The same entries with the texts that a list has left out. They come from each entry's own
 * file, a few KB, once a visitor looks at them. Until then the outlines are given.
 */
export function useFullEntries(entries: Entry[], looking = true): Entry[] {
  const [, setRead] = React.useState(0);
  const missing = entries.filter((entry) => entry.outline).map(entryRef);
  const key = missing.filter((ref) => !texts.has(ref)).join(",");
  React.useEffect(() => {
    if (!key || !looking) return;
    let gone = false;
    for (const ref of key.split(","))
      void readTexts(ref).then(() => {
        if (!gone) setRead((count) => count + 1);
      });
    return () => {
      gone = true;
    };
  }, [key, looking]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says which texts are there
  return React.useMemo(() => entries.map(withTexts), [entries, key]);
}

export function useFullEntry(entry: Entry): Entry {
  const one = React.useMemo(() => [entry], [entry]);
  return useFullEntries(one)[0];
}

/** What has been read by name. `null` is an entry that the directory does not have. */
const named = new Map<string, Entry | null>();

/**
 * The entries that an address names, `category/slug,category/slug`, each read from its own
 * file. `keep` takes an entry that the page has already, so that naming it reads nothing.
 */
export function useNamedEntries(param: string, limit: number) {
  const [failed, setFailed] = React.useState<string[]>([]);
  const names = entryNames(param);
  const missing = names.filter((ref) => !named.has(ref) && !failed.includes(ref)).join(",");
  React.useEffect(() => {
    if (!missing) return;
    let gone = false;
    const asked = missing.split(",");
    void readNamedEntries(asked).then((read) => {
      for (const ref of asked) if (!read.failed.includes(ref)) named.set(ref, null);
      for (const entry of read.entries) named.set(entryRef(entry), entry);
      if (!gone) setFailed((before) => [...before, ...read.failed]);
    });
    return () => {
      gone = true;
    };
  }, [missing]);
  const entries = React.useMemo(
    () =>
      resolveCompareParam(
        [...named.values()].filter((entry) => entry !== null),
        param,
        limit,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `missing` says what has been read
    [param, limit, missing],
  );
  return {
    entries,
    reading: Boolean(missing),
    failed: failed.filter((ref) => names.includes(ref) && !named.has(ref)),
    retry: React.useCallback(() => setFailed([]), []),
    keep: React.useCallback((entry: Entry) => void named.set(entryRef(entry), entry), []),
  };
}
