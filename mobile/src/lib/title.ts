import { money } from "./money";
import { calmCase, shareableWords } from "./page";
import { paragraphsOf, type Paragraph } from "./paragraphs";
import { rowsOf, shopOf } from "./receipt";
import { sumOf } from "./receipt-list";
import type { Kind, Page, Scan } from "./types";

const MAX_TITLE = 60;
const MIN_LETTERS = 4;
const KIND_NAME: Readonly<Record<Kind, string>> = { document: "Document", id: "ID", receipt: "Receipt", card: "Business card", code: "Code" };

export const dayOf = (at: Date): string => at.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const dated = (kind: Kind, at: Date): string => `${KIND_NAME[kind]} ${dayOf(at)}`;

/** The first line with real words in it. For a receipt that's the shop, and for a business card the name found on it. IDs never take a name from their text, so no one's details show in the list. */
export function suggestTitle(kind: Kind, lines: readonly string[], at: Date): string {
  const shop = kind === "receipt" ? shopOf(lines) : null;
  const line = shop ?? (kind === "document" || kind === "card" ? lines.find((text) => (text.match(/\p{L}/gu) ?? []).length >= MIN_LETTERS) : undefined);
  return line ? calmCase(line).slice(0, MAX_TITLE).trim() : dated(kind, at);
}

/** A name that works on any computer. */
export const fileName = (title: string): string => title.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, MAX_TITLE) || "Scan";

/** "2026-12-05" the way this phone writes dates. */
export const dayName = (day: string): string => dayOf(new Date(`${day}T12:00:00`));

/** "2026-12" as "December 2026". */
export const monthName = (month: string): string => new Date(`${month}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });

/** What some receipts add up to, such as "$11.69 + €9.00". Empty when none has a total. */
export const sumsText = (scans: readonly Scan[]): string => sumOf(scans).map(({ total, currency }) => money(total, currency)).join(" + ");

/** How many pages and when, for the list, where the picture already shows what it is. A receipt shows its total. */
export function shortDetailOf({ kind, pages, createdAt, receipt }: Scan): string {
  if (kind === "receipt" && receipt) return [receipt.total === null ? null : money(receipt.total, receipt.currency), receipt.date ? dayName(receipt.date) : dayOf(new Date(createdAt))].filter(Boolean).join(", ");
  return `${pages.length > 1 ? `${pages.length} pages, ` : ""}${dayOf(new Date(createdAt))}`;
}

export const detailOf = (scan: Scan): string => `${KIND_NAME[scan.kind]}, ${shortDetailOf(scan)}`;

/** A page's text for Word and translation, without anything blacked out. Receipts keep each name next to its price. */
export const paragraphsOn = ({ kind }: Scan, page: Page): readonly Paragraph[] => (kind === "receipt" ? rowsOf(shareableWords(page)).map((text) => ({ text, heading: false })) : paragraphsOf(shareableWords(page)));
