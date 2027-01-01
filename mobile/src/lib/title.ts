import { contactFrom, contactTitle } from "./contact";
import { money } from "./money";
import { calmCase, hiddenWords, linesOf, shareableWords, wordList } from "./page";
import { paragraphsOf, type Paragraph } from "./paragraphs";
import { rowsOf, shopOf } from "./receipt";
import { sumOf } from "./receipt-list";
import type { Block } from "./docx";
import { tablesOn, type Table } from "./tables";
import type { Kind, Page, Scan, Word } from "./types";

const MAX_TITLE = 60;
const MIN_LETTERS = 4;
const KIND_NAME: Readonly<Record<Kind, string>> = { document: "Document", id: "ID", receipt: "Receipt", card: "Business card", code: "Code" };

export const dayOf = (at: Date): string => at.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const dated = (kind: Kind, at: Date): string => `${KIND_NAME[kind]} ${dayOf(at)}`;

/** The first line with real words in it. For a receipt that's the shop, and for a business card the name found on it. IDs never take a name from their text, so no one's details show in the list. */
export function suggestTitle(kind: Kind, lines: readonly string[], at: Date): string {
  const shop = kind === "receipt" ? shopOf(lines) : null;
  const line = shop ?? (kind === "document" || kind === "card" ? lines.find((text) => (text.match(/\p{L}/gu) ?? []).length >= MIN_LETTERS) : undefined);
  // Bullets and stray marks at the start aren't part of a name.
  return line ? calmCase(line.replace(/^[^\p{L}\p{N}(\["'“‘¿¡#]+/u, "")).slice(0, MAX_TITLE).trim() : dated(kind, at);
}

/** A scan's own name, from what's on its pages. Words under a black box are never used. */
export function nameFor(kind: Kind, pages: readonly Page[], at: Date): string {
  const first = pages[0] ? shareableWords(pages[0]) : [];
  if (kind === "receipt") return suggestTitle(kind, rowsOf(first), at);
  const person = kind === "card" ? contactTitle(contactFrom(first)) : null;
  return suggestTitle(kind, person ? [person] : pages.flatMap((page) => linesOf(shareableWords(page))), at);
}

/** True when the name holds a word that's blacked out on a page and can't be read anywhere else in the scan. */
export function hiddenInTitle({ title, pages }: Pick<Scan, "title" | "pages">): boolean {
  const hidden = hiddenWords(pages);
  return wordList(title).some((word) => hidden.has(word));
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

/** The tables on a page, without anything blacked out. */
export const tablesIn = (page: Page): readonly Table[] => tablesOn(shareableWords(page));

/** A page for Word: its tables as tables, and the text around them as paragraphs. */
export function blocksOn(scan: Scan, page: Page): readonly Block[] {
  const tables = tablesIn(page);
  const blocks: Block[] = [];
  let words = shareableWords(page);
  for (const table of tables) {
    const middle = ({ y, h }: Word): number => y + h / 2;
    blocks.push(...paragraphsOf(words.filter((word) => middle(word) < table.top)), table);
    words = words.filter((word) => middle(word) > table.bottom);
  }
  return tables.length ? [...blocks, ...paragraphsOf(words)] : paragraphsOn(scan, page);
}

/** A page's text for Word and translation, without anything blacked out. Receipts keep each name next to its price. */
export const paragraphsOn = ({ kind }: Scan, page: Page): readonly Paragraph[] => (kind === "receipt" ? rowsOf(shareableWords(page)).map((text) => ({ text, heading: false })) : paragraphsOf(shareableWords(page)));
