import {
  compareContextInteractiveSelectionParam,
  compareContextInteractiveShareUrl,
  compareContextSelectionChanged,
} from "@/lib/compare-context-interactive-ui-lib";
import { hasCompareItem, resolveCompareParam, toggleCompareItem } from "@/lib/compare-selection";
import { entryRef, type EntryIdentity } from "@/lib/entry-identity";
import type { Entry } from "@/types/registry";

export interface CompareActions {
  setOpen: (open: boolean) => void;
  toggle: (e: Entry) => boolean;
  clear: () => void;
  has: (entry: EntryIdentity) => boolean;
  /** Hydrate selection from a `cat/slug,cat/slug` URL param string, and read what is missing. */
  hydrate: (param: string) => Promise<void>;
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
  readNamed: (param: string) => Promise<Entry[]> = async (param) =>
    (await import("@/lib/directory-navigation")).readNamedEntries(param),
): CompareStore {
  let state: CompareState = { items: [], open: false };
  const listeners = new Set<() => void>();
  const setState = (next: CompareState) => {
    if (next === state) return;
    state = next;
    for (const l of listeners) l();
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
    hydrate: async (param) => {
      const turn = ++asked;
      if (!param) {
        if (state.items.length) setState({ ...state, items: [] });
        return;
      }
      // Read only what the selection does not have yet.
      const chosen = new Set(state.items.map(entryRef));
      const missing = param.split(",").filter((ref) => !chosen.has(ref.trim()));
      let read: Entry[] = [];
      if (missing.length) {
        read = await readNamed(missing.join(","));
        if (turn !== asked) return;
      }
      const next = resolveCompareParam([...state.items, ...read], param);
      if (compareContextSelectionChanged(next, state.items)) {
        setState({ ...state, items: next });
      }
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
