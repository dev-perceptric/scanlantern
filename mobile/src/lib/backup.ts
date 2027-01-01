// The list inside a backup file. Its pictures lie next to it.
import { isScan, VERSION } from "./sync";
import type { Scan } from "./types";

export const backupText = (scans: readonly Scan[]): string => JSON.stringify({ version: VERSION, scans });

/** The scans in a backup. Each is checked, because a file can come from anywhere. */
export function scansIn(text: string): readonly Scan[] {
  const data = JSON.parse(text) as { readonly version?: unknown; readonly scans?: unknown } | null;
  if (typeof data?.version === "number" && data.version > VERSION) throw new Error("This backup was made by a newer ScanLantern. Update the app first, then try again.");
  if (data?.version !== VERSION || !Array.isArray(data.scans) || !data.scans.every(isScan)) throw new Error("This backup is damaged, so nothing was changed.");
  return data.scans as readonly Scan[]; // checked just above
}
