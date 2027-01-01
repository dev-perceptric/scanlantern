// What iPhone search may know about the scans.
import { isHidden } from "./folder-rules";
import { textOf } from "./page";
import type { Scan } from "./types";

export interface SearchItem {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

const MAX_TEXT = 5_000;

/** IDs, codes and locked folders are left out, and so is anything blacked out. */
export const searchItems = (scans: readonly Scan[], locked: readonly string[] | null): readonly SearchItem[] =>
  scans.filter((scan) => scan.kind !== "id" && scan.kind !== "code" && !isHidden(scan, locked, [])).map((scan) => ({ id: scan.id, title: scan.title, text: textOf(scan).slice(0, MAX_TEXT) }));
