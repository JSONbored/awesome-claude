import {
  compareContextInteractiveSelectionParam,
  compareContextInteractiveShareUrl,
  compareContextSelectionChanged,
} from "@/lib/compare-context-interactive-ui-lib";
import { hasCompareItem, resolveCompareParam, toggleCompareItem } from "@/lib/compare-selection";
import type { readNamedEntries } from "@/lib/directory-navigation";
import { entryNames, entryRef, parseEntryRef, type EntryIdentity } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

export interface CompareActions {
  setOpen: (open: boolean) => void;
  toggle: (e: Entry) => boolean;
  clear: () => void;
  has: (entry: EntryIdentity) => boolean;
  /** Select the entries of a `cat/slug,cat/slug` URL param string from those that a page has. */
  select: (param: string, find: (category: string, slug: string) => Entry | undefined) => void;
  /** The same for a page without them: reads what is missing, and says what could not be read. */
  hydrate: (param: string) => Promise<string[]>;
  /** Serialize current selection back to URL param shape. */
  serialize: () => string;
  /** Absolute URL that rehydrates the current selection on /browse. */
  getShareUrl: () => string;
}

export interface CompareState {
  items: Entry[];
  open: boolean;
}

export interface CompareStore {
  getState: () => CompareState;
  subscribe: (listener: () => void) => () => void;
  actions: CompareActions;
}

/**
 * A tiny external store backs the compare selection. Splitting state from the
 * stable `actions` object lets cards subscribe narrowly (see `useIsCompared`):
 * toggling one card only re-renders that card plus the singletons that read the
 * full state, instead of every visible `ResourceCard`.
 */
export function createCompareStore(
  readNamed: typeof readNamedEntries = async (names) =>
    (await import("@/lib/directory-navigation")).readNamedEntries(names),
): CompareStore {
  let state: CompareState = { items: [], open: false };
  const listeners = new Set<() => void>();
  const setState = (next: CompareState) => {
    if (next === state) return;
    state = next;
    for (const l of listeners) l();
  };

  const setItems = (items: Entry[]) => {
    if (compareContextSelectionChanged(items, state.items)) setState({ ...state, items });
  };

  // The selection asked for last wins, also when an earlier one takes longer to read.
  let asked = 0;

  const actions: CompareActions = {
    setOpen: (open) => {
      if (state.open === open) return;
      setState({ ...state, open });
    },
    toggle: (e) => {
      const cur = state.items;
      const next = toggleCompareItem(cur, e);
      if (next === cur) return false;
      setState({ ...state, items: next });
      return true;
    },
    clear: () => {
      asked += 1;
      if (state.items.length === 0 && !state.open) return;
      setState({ items: [], open: false });
    },
    has: (entry) => hasCompareItem(state.items, entry),
    select: (param, find) => {
      asked += 1;
      const found = entryNames(param).flatMap((ref) => {
        const id = parseEntryRef(ref);
        return (id && find(id.category, id.slug)) || [];
      });
      setItems(resolveCompareParam([...state.items, ...found], param));
    },
    hydrate: async (param) => {
      const turn = ++asked;
      const chosen = new Set(state.items.map(entryRef));
      const missing = entryNames(param).filter((ref) => !chosen.has(ref));
      const { entries, failed } = missing.length
        ? await readNamed(missing)
        : { entries: [], failed: [] };
      if (turn !== asked) return [];
      // What a visitor has added while the entries were read stays, behind them.
      const added = state.items.map(entryRef).filter((ref) => !chosen.has(ref));
      setItems(resolveCompareParam([...state.items, ...entries], [param, ...added].join()));
      return failed;
    },
    serialize: () => compareContextInteractiveSelectionParam(state.items),
    getShareUrl: () => compareContextInteractiveShareUrl(state.items),
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    actions,
  };
}
