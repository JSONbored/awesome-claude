import * as React from "react";
import { resolveCompareParam } from "@/lib/compare-selection";
import { readEntryCards, readNamedEntries } from "@/lib/directory-navigation";
import { entryRef } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

/** The texts that outlineCard() leaves out. */
const TEXTS = [
  "safetyNotes",
  "privacyNotes",
  "prerequisites",
  "usageSnippet",
  "configSnippet",
  "fullCopy",
  "harnessVariants",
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
  return found ? { ...entry, ...found, outline: undefined } : entry;
}

/**
 * The same entries with the texts that a list has left out. They come from each entry's own
 * file, a few KB, once a component that shows them is there. Until then the outlines are given.
 */
export function useFullEntries(entries: Entry[]): Entry[] {
  const [, setRead] = React.useState(0);
  const missing = entries.filter((entry) => entry.outline).map(entryRef);
  const key = missing.filter((ref) => !texts.has(ref)).join(",");
  React.useEffect(() => {
    if (!key) return;
    let gone = false;
    void Promise.all(key.split(",").map(readTexts)).then(() => {
      if (!gone) setRead((count) => count + 1);
    });
    return () => {
      gone = true;
    };
  }, [key]);
  return React.useMemo(() => entries.map(withTexts), [entries, key]);
}

export function useFullEntry(entry: Entry): Entry {
  const one = React.useMemo(() => [entry], [entry]);
  return useFullEntries(one)[0];
}

const named = new Map<string, Entry>();

/**
 * The entries that an address names, `category/slug,category/slug`, each read from its own
 * file. `keep` takes an entry that the page has already, so that naming it reads nothing.
 */
export function useNamedEntries(param: string, limit: number) {
  const [read, setRead] = React.useState("");
  const missing = param
    .split(",")
    .map((ref) => ref.trim())
    .filter((ref) => ref && !named.has(ref))
    .join(",");
  React.useEffect(() => {
    if (!missing) return;
    let gone = false;
    void readNamedEntries(missing).then((entries) => {
      for (const entry of entries) named.set(entryRef(entry), entry);
      if (!gone) setRead(missing);
    });
    return () => {
      gone = true;
    };
  }, [missing]);
  const entries = React.useMemo(
    () => resolveCompareParam([...named.values()], param, limit),
    // `read` says that the map has got the entries that were missing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [param, limit, read, missing],
  );
  const keep = React.useCallback((entry: Entry) => void named.set(entryRef(entry), entry), []);
  return { entries, reading: Boolean(missing) && missing !== read, keep };
}
