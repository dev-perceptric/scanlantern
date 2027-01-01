// Reads the shop, date and total from a receipt's words. Anything unclear is left empty for the person to fill in.
import { findCurrency, hasCents, readAmount } from "./money";
import { calmCase } from "./page";
import type { Receipt, Word } from "./types";

interface Line {
  readonly text: string;
  readonly x: number;
  readonly middle: number;
  readonly height: number;
}

function linesWithPlaces(words: readonly Word[]): readonly Line[] {
  const lines = new Map<number, Word[]>();
  words.forEach((word) => lines.set(word.line, [...(lines.get(word.line) ?? []), word]));
  return [...lines.values()].map((line) => ({
    text: line.map(({ text }) => text).join(" "),
    x: Math.min(...line.map(({ x }) => x)),
    middle: line.reduce((sum, { y, h }) => sum + y + h / 2, 0) / line.length,
    height: Math.max(...line.map(({ h }) => h)),
  }));
}

/** The printed rows, top to bottom. "Total" and its price are read as two lines, so lines at the same height are joined. */
export function rowsOf(words: readonly Word[]): readonly string[] {
  const rows: Line[][] = [];
  for (const line of [...linesWithPlaces(words)].sort((a, b) => a.middle - b.middle)) {
    const first = rows.at(-1)?.[0];
    if (first && line.middle - first.middle < Math.min(first.height, line.height) / 2) rows.at(-1)?.push(line);
    else rows.push([line]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x).map(({ text }) => text).join(" "));
}

const TOTAL = /\btotale?s?\b|\b(amount|balance) (due|payable)\b|\bto pay\b|\b(summe|gesamt(betrag|summe)?|zu zahlen|montant|te betalen|totaal|razem|suma|summa)\b|t[oổ]ng c[oộ]ng|th[aà]nh ti[eề]n|合計|总计|總計|합계/i;
const OTHER_TOTAL = /sub.?total|sous.?total|zwischensumme|savings?|saved|discount|points|before|tendered|\bpaid\b|\b(cash|change|tip|saldo)\b/i;
const TAX = /\b(tax(es)?|vat|gst|hst|tva|iva|mwst|ust|btw|moms)\b/i;
const WITH_TAX = /\binc|\bttc\b|\binkl/i;
const COUNT = /\b(items?|qty|articles?|pieces?)\b/i;

const isTotal = (row: string): boolean => TOTAL.test(row) && !OTHER_TOTAL.test(row) && (!TAX.test(row) || WITH_TAX.test(row)) && (!COUNT.test(row) || hasCents(row));

/** Tips and service are added below the first total, so the highest one is what was paid. */
export function readTotal(rows: readonly string[], currency: string | null): number | null {
  const totals = rows.flatMap((row, index) => {
    if (!isTotal(row)) return [];
    const next = rows[index + 1] ?? "";
    const amount = readAmount(row, currency) ?? (/\p{L}{4}/u.test(next) ? null : readAmount(next, currency));
    return amount === null ? [] : [amount];
  });
  return totals.length ? Math.max(...totals) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_ENDS = ["uary", "ruary", "ch", "il", "", "e", "y", "ust", "t(?:ember)?", "ober", "ember", "ember"];
const MONTH = `(${MONTHS.map((month, index) => `${month}(?:${MONTH_ENDS[index]})?`).join("|")})\\.?`;
const monthOf = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const MONTH_FIRST = ["US", "PH"];
const MAX_AGE_YEARS = 20;
const DAY_MS = 86_400_000;

const two = (value: number): string => String(value).padStart(2, "0");
/** A day as "2026-12-05", in the phone's own time. */
export const dayKey = (at: Date): string => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;

function day(year: number, month: number, date: number, today: Date): string | null {
  const full = year < 100 ? year + 2000 : year;
  const at = new Date(full, month - 1, date);
  const real = at.getMonth() === month - 1 && at.getDate() === date;
  const likely = at.getTime() < today.getTime() + DAY_MS && full > today.getFullYear() - MAX_AGE_YEARS;
  return real && likely ? dayKey(at) : null;
}

/** Finds a date that exists and has already happened. */
export function readDate(text: string, region: string, today: Date): string | null {
  const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]), today);
  const named = new RegExp(`\\b(\\d{1,2})[ .-]*${MONTH}[ ,.'-]*(\\d{4}|\\d{2})\\b`, "i").exec(text);
  if (named) return day(Number(named[3]), monthOf(named[2]), Number(named[1]), today);
  const american = new RegExp(`\\b${MONTH} *(\\d{1,2})(?:st|nd|rd|th)?[ ,.']+(\\d{4}|\\d{2})\\b`, "i").exec(text);
  if (american) return day(Number(american[3]), monthOf(american[1]), Number(american[2]), today);
  const numbers = /\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/.exec(text);
  if (!numbers) return null;
  const [first, second, year] = [Number(numbers[1]), Number(numbers[3]), Number(numbers[4])];
  const dayFirst = day(year, second, first, today);
  const monthFirst = day(year, first, second, today);
  return MONTH_FIRST.includes(region) && numbers[2] !== "." ? (monthFirst ?? dayFirst) : (dayFirst ?? monthFirst);
}

const TOP_ROWS = 8;
const MIN_LETTERS = 3;
const NOT_A_SHOP = /^(receipt|invoice|tax invoice|sales receipt|welcome.*|thank.*|customer copy|order.*|table.*)$|www\.|https?:|@|\.com\b|\b(tel|phone|fax)\b|^\d+\w? .*\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|blvd|way)\b/i;

/** The first row near the top that reads like a name. */
export function shopOf(rows: readonly string[]): string | null {
  const name = rows.slice(0, TOP_ROWS).find((row) => {
    const letters = (row.match(/\p{L}/gu) ?? []).length;
    return letters >= MIN_LETTERS && letters * 2 > row.replace(/\s/g, "").length && !NOT_A_SHOP.test(row.trim());
  });
  return name ? calmCase(name) : null;
}

export function readReceipt(rows: readonly string[], region: string, today: Date): Receipt {
  const currency = findCurrency(rows, region);
  const date = rows.reduce<string | null>((found, row) => found ?? readDate(row, region, today), null);
  return { date, total: readTotal(rows, currency), currency };
}

const OTHER_PAPERS = /\b(invoice|agreement|contract|statement|quote|quotation|estimate|rechnung|facture)\b/i;
const SHOP_WORDS = [/\breceipt\b/i, /sub.?total/i, TAX, /\b(visa|mastercard|amex|debit|credit|contactless)\b/i, /\b(cash|change|tendered)\b/i, /\bthank you\b|\bdanke\b|\bmerci\b|\bgracias\b|c[aả]m [oơ]n/i, /\b(cashier|till|register|server|kasse|bon|ticket)\b/i];
const TALL = 1.9;
const MIN_SIGNS = 2;

/** True for a paper with a total and at least two signs of a shop. */
export function looksLikeReceipt(words: readonly Word[], shape: number): boolean {
  const rows = rowsOf(words);
  const text = rows.join("\n");
  if (OTHER_PAPERS.test(text) || readTotal(rows, null) === null) return false;
  return SHOP_WORDS.filter((sign) => sign.test(text)).length + (shape > TALL ? 1 : 0) >= MIN_SIGNS;
}

/** The country the phone is set to, such as "US". */
export const phoneRegion = (): string => /-([A-Z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] ?? "";
