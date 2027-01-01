// Only for previewing screens in a browser during development. It forgets everything on reload.
import type { StorageKey } from "./storage";

const values = new Map<StorageKey, string>();

export const readValue = (key: StorageKey): string | null => values.get(key) ?? null;

export function saveValue(key: StorageKey, value: string | null): void {
  if (value === null) values.delete(key);
  else values.set(key, value);
}
