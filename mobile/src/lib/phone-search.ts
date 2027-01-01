// Whether iPhone search may find scans. It's off until the person turns it on.
import { useSyncExternalStore } from "react";
import { readValue, saveValue } from "./storage";

const listeners = new Set<() => void>();
let enabled: boolean | null = null;

const read = (): boolean => {
  try {
    return (enabled ??= readValue("search") === "on");
  } catch {
    return false; // iOS can refuse to read it, and keeping scans out of search is the safe side
  }
};

export function usePhoneSearch(): { readonly enabled: boolean; readonly setEnabled: (on: boolean) => void } {
  const now = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, read, read);
  return {
    enabled: now,
    setEnabled: (on) => {
      saveValue("search", on ? "on" : null);
      enabled = on;
      listeners.forEach((listener) => listener());
    },
  };
}
