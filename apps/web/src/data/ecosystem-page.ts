import { ENTRIES, REGISTRY_GENERATED_AT } from "@/data/entries";
import { HARNESSES } from "@/types/registry";

/** What the page on the ecosystem says about the registry. */
export function ecosystemPage() {
  return {
    entryCount: ENTRIES.length,
    generatedAt: REGISTRY_GENERATED_AT,
    // As the filters of Browse do: a listing names a harness in `harness` or in `platforms`.
    coverage: HARNESSES.map(({ id }) => {
      const count = ENTRIES.filter(
        (entry) => entry.harness?.includes(id) || entry.platforms.includes(id),
      ).length;
      return { id, count, pct: ENTRIES.length ? Math.round((count / ENTRIES.length) * 100) : 0 };
    }),
  };
}

export type EcosystemData = ReturnType<typeof ecosystemPage>;
