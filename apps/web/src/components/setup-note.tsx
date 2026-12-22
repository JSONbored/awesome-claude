import type { Entry, Harness } from "@/types/registry";

/** Where a config goes in an app and what to set first. It belongs next to every copy of it. */
export function SetupNote({ entry, harness }: { entry: Entry; harness?: string | null }) {
  const note = entry.harnessVariants?.[(harness ?? "claude-code") as Harness]?.note;
  return note ? <p className="mt-2 text-xs leading-5 text-ink-muted">{note}</p> : null;
}
