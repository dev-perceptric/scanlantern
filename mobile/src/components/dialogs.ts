import { Alert, Platform } from "react-native";

export function tell(title: string, text: string): void {
  if (Platform.OS === "web") window.alert(`${title}\n${text}`);
  else Alert.alert(title, text);
}

export const problem = (title: string, error: unknown): void => tell(title, error instanceof Error && error.message ? error.message : "Try again.");

/** Asks before something that can't be undone. */
export function confirmDelete(title: string, text: string, go: () => void): void {
  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n${text}`)) go();
  } else Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
}
