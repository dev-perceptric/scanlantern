// Small values kept in the iOS Keychain, on this phone only.
import * as SecureStore from "expo-secure-store";

export type StorageKey = "theme" | "lock" | "sync" | "folders" | "search";

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const readValue = (key: StorageKey): string | null => SecureStore.getItem(key, OPTIONS);

export function saveValue(key: StorageKey, value: string | null): void {
  if (value === null) SecureStore.deleteItemAsync(key, OPTIONS).catch(() => undefined); // the old value stays, which for the lock is the safe side
  else SecureStore.setItem(key, value, OPTIONS);
}
