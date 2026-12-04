import { useSyncExternalStore } from 'react';

// Whether Break mode is open, as a tiny module-level store. Two unrelated
// places open it -- the room menu (inside Header) and the "Reconnecting…"
// banner (a sibling of Header in both workspaces) -- and threading an
// open/close pair through both workspaces for one overlay isn't worth it.

/** Where a break was started from; reported to analytics. */
export type BreakSource = 'header' | 'menu' | 'reconnecting' | 'landing' | 'shared';

let open = false;
let source: BreakSource = 'menu';
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

export const openBreakMode = (from: BreakSource = 'menu') => {
  if (!open) source = from;
  set(true);
};
export const closeBreakMode = () => set(false);
export const breakModeSource = () => source;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBreakModeOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open, () => false);
}
