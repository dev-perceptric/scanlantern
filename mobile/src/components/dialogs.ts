import { Alert, Platform } from "react-native";
import { KEEP_DAYS } from "@/lib/versions";

export function tell(title: string, text: string): void {
  if (Platform.OS === "web") window.alert(`${title}\n${text}`);
  else Alert.alert(title, text);
}

export const problem = (title: string, error: unknown): void => tell(title, error instanceof Error && error.message ? error.message : "Try again.");

/** Asks for the password of a file. Null means the person cancelled. */
export function askPassword(file: string, wrong: boolean): Promise<string | null> {
  const title = wrong ? "That password didn't work" : "This PDF is locked";
  const text = `${wrong ? "Check it and try again." : "Type its password to open it."}\n${file}`;
  return ask(title, text, "Open", "secure-text");
}

function ask(title: string, text: string, go: string, type: "secure-text" | "plain-text", value = ""): Promise<string | null> {
  if (Platform.OS === "web") return Promise.resolve(window.prompt(`${title}\n${text}`, value));
  return new Promise((resolve) => Alert.prompt(title, text, [{ text: "Cancel", style: "cancel", onPress: () => resolve(null) }, { text: go, onPress: (typed?: string) => resolve(typed ?? "") }], type, value));
}

export const askBackupPassword = (): Promise<string | null> => ask("Open your backup", "Type the password you chose when you made it.", "Open", "secure-text");

/** Asks for a short text, such as a folder's name. Null means the person cancelled. */
export const askName = (title: string, text: string, value = ""): Promise<string | null> => ask(title, text, "Save", "plain-text", value);

/** What happens to something that was just deleted. */
export const DELETE_TEXT = `You can bring it back for ${KEEP_DAYS} days. It waits in Settings, under Recently deleted.`;

/** Asks before deleting. */
export function confirmDelete(title: string, text: string, go: () => void): void {
  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n${text}`)) go();
  } else Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
}
