import { Alert, Platform } from "react-native";

export function tell(title: string, text: string): void {
  if (Platform.OS === "web") window.alert(`${title}\n${text}`);
  else Alert.alert(title, text);
}

export const problem = (title: string, error: unknown): void => tell(title, error instanceof Error && error.message ? error.message : "Try again.");

/** Asks for the password of a file. Null means the person cancelled. */
export function askPassword(file: string, wrong: boolean): Promise<string | null> {
  const title = wrong ? "That password didn't work" : "This PDF is locked";
  const text = `${wrong ? "Check it and try again." : "Type its password to open it."}\n${file}`;
  if (Platform.OS === "web") return Promise.resolve(window.prompt(`${title}\n${text}`));
  return new Promise((resolve) => Alert.prompt(title, text, [{ text: "Cancel", style: "cancel", onPress: () => resolve(null) }, { text: "Open", onPress: (password?: string) => resolve(password ?? "") }], "secure-text"));
}

/** Asks before something that can't be undone. */
export function confirmDelete(title: string, text: string, go: () => void): void {
  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n${text}`)) go();
  } else Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
}
