// How the list of scans is shown right now. It starts fresh each time the app opens, so no scan seems to be missing.
import { useSyncExternalStore } from "react";
import { EVERYTHING, type View } from "./shelf";

let view: View = EVERYTHING;
const listeners = new Set<() => void>();

export function setView(change: Partial<View>): void {
  view = { ...view, ...change };
  listeners.forEach((listener) => listener());
}

export const useView = (): View =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => view,
    () => view,
  );
