// Putting the list of scans in order: folders, favorites, kinds and sorting.
import type { Kind, Scan } from "./types";

export const SORTS = ["newest", "oldest", "changed", "name"] as const;
export type Sort = (typeof SORTS)[number];

export interface View {
  readonly sort: Sort;
  readonly kind: Kind | null;
  readonly folder: string | null;
  readonly favorites: boolean;
}

export const EVERYTHING: View = { sort: "newest", kind: null, folder: null, favorites: false };

export const isFiltered = ({ kind, folder, favorites }: View): boolean => kind !== null || folder !== null || favorites;

const ORDER: Readonly<Record<Sort, (a: Scan, b: Scan) => number>> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  changed: (a, b) => b.changedAt - a.changedAt,
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }),
};

export const arranged = (scans: readonly Scan[], { sort, kind, folder, favorites }: View): readonly Scan[] =>
  scans.filter((scan) => (kind === null || scan.kind === kind) && (folder === null || scan.folder === folder) && (!favorites || scan.favorite)).sort(ORDER[sort]);

/** Every folder that has a scan in it, by name. */
export const foldersOf = (scans: readonly Scan[]): readonly string[] => [...new Set(scans.flatMap(({ folder }) => (folder === null ? [] : [folder])))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const MAX_FOLDER = 40;
/** The folder a person means. "taxes" finds "Taxes", so a small slip doesn't make a second one. Null for an empty name. */
export function folderNamed(text: string, folders: readonly string[]): string | null {
  const name = text.replace(/\s+/g, " ").trim().slice(0, MAX_FOLDER);
  return name ? (folders.find((folder) => folder.localeCompare(name, undefined, { sensitivity: "accent" }) === 0) ?? name) : null;
}

const MAX_NAME = 60;
/** "Lease" as "Lease copy", then "Lease copy 2". */
export function copyName(title: string, titles: readonly string[]): string {
  const base = `${title.replace(/ copy( \d+)?$/, "").slice(0, MAX_NAME - 8)} copy`;
  for (let number = 1; ; number += 1) {
    const name = number === 1 ? base : `${base} ${number}`;
    if (!titles.includes(name)) return name;
  }
}

/** Moves one thing to another place. */
export function moved<T>(items: readonly T[], from: number, to: number): readonly T[] {
  const left = items.filter((_, index) => index !== from);
  return [...left.slice(0, to), items[from], ...left.slice(to)];
}
