import * as React from "react";
import {
  createCompareStore,
  type CompareActions,
  type CompareState,
  type CompareStore,
} from "@/lib/compare-store";
import { hasCompareItem } from "@/lib/compare-selection";
import type { EntryIdentity } from "@/lib/entry-identity";

/** Full context value: live state spread together with the stable actions. */
export interface CompareCtx extends CompareState, CompareActions {}

const StoreCtx = React.createContext<CompareStore | null>(null);

export function CompareProvider({ children }: { children: React.ReactNode }) {
  const [store] = React.useState(() => createCompareStore());
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>;
}

function useStore(): CompareStore {
  const store = React.useContext(StoreCtx);
  if (!store) throw new Error("useCompare must be used within CompareProvider");
  return store;
}

/** Stable action handlers — never changes identity, so consuming it never
 * triggers a re-render when the selection changes. */
export function useCompareActions(): CompareActions {
  return useStore().actions;
}

/** Narrow per-card subscription: a card re-renders only when its own
 * membership in the compare set flips, not on every selection change. */
export function useIsCompared(entry: EntryIdentity): boolean {
  const store = useStore();
  return React.useSyncExternalStore(
    store.subscribe,
    () => hasCompareItem(store.getState().items, entry),
    () => false,
  );
}

/** Full compare context (live state + actions). Use for the drawer/tray and
 * page-level consumers; per-card components should prefer `useIsCompared` +
 * `useCompareActions` to avoid re-rendering on every selection change. */
export function useCompare(): CompareCtx {
  const store = useStore();
  const state = React.useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, ...store.actions };
}
