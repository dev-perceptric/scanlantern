// Small values kept in the iOS Keychain, on this phone only.
import * as SecureStore from "expo-secure-store";

export type StorageKey = "theme" | "lock";

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const readValue = (key: StorageKey): string | null => SecureStore.getItem(key, OPTIONS);

export function saveValue(key: StorageKey, value: string | null): void {
  if (value === null) void SecureStore.deleteItemAsync(key, OPTIONS);
  else SecureStore.setItem(key, value, OPTIONS);
}
