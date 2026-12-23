import * as React from "react";
import { loadPart } from "@/lib/load-part";

type Search = (typeof import("@/data/browse-search"))["search"];

/** The search over the whole directory, which a page loads only once a visitor wants it. */
export function useCatalogSearch(wanted: boolean): Search | null {
  const [search, setSearch] = React.useState<Search | null>(null);
  React.useEffect(() => {
    if (!wanted || search) return;
    let gone = false;
    void loadPart(() => import("@/data/browse-search")).then((loaded) => {
      if (loaded && !gone) setSearch(() => loaded.search);
    });
    return () => {
      gone = true;
    };
  }, [wanted, search]);
  return search;
}
