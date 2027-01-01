import type { Kind, Scan } from "./types";

const MAX_TITLE = 60;
const MIN_LETTERS = 4;
const KIND_NAME: Readonly<Record<Kind, string>> = { document: "Document", id: "ID", code: "Code" };

const dayOf = (at: Date): string => at.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const dated = (kind: Kind, at: Date): string => `${KIND_NAME[kind]} ${dayOf(at)}`;

/** The first line with real words in it. IDs never take a name from their text, so no one's details show in the list. */
export function suggestTitle(kind: Kind, lines: readonly string[], at: Date): string {
  const line = kind === "document" ? lines.find((text) => (text.match(/\p{L}/gu) ?? []).length >= MIN_LETTERS) : undefined;
  if (!line) return dated(kind, at);
  const calm = line === line.toUpperCase() ? line.charAt(0) + line.slice(1).toLowerCase() : line;
  return calm.slice(0, MAX_TITLE).trim();
}

/** A name that works on any computer. */
export const fileName = (title: string): string => title.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, MAX_TITLE) || "Scan";

/** How many pages and when, for the list, where the picture already shows what it is. */
export const shortDetailOf = ({ pages, createdAt }: Scan): string => `${pages.length > 1 ? `${pages.length} pages, ` : ""}${dayOf(new Date(createdAt))}`;

export const detailOf = (scan: Scan): string => `${KIND_NAME[scan.kind]}, ${shortDetailOf(scan)}`;
