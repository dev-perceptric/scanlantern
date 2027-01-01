// The receipts list: months, totals and the spreadsheet.
import { addUp, plainAmount } from "./money";
import { dayKey } from "./receipt";
import type { Scan } from "./types";

export interface Month {
  /** Such as "2026-12". */
  readonly month: string;
  readonly scans: readonly Scan[];
}

export interface Sum {
  readonly currency: string | null;
  readonly total: number;
}

/** The day on the paper, or the day it was scanned. */
export const receiptDay = ({ receipt, createdAt }: Scan): string => receipt?.date ?? dayKey(new Date(createdAt));
const oldestFirst = (a: Scan, b: Scan): number => receiptDay(a).localeCompare(receiptDay(b)) || a.createdAt - b.createdAt;

export function byMonth(scans: readonly Scan[]): readonly Month[] {
  const months = new Map<string, Scan[]>();
  [...scans].sort((a, b) => oldestFirst(b, a)).forEach((scan) => {
    const month = receiptDay(scan).slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), scan]);
  });
  return [...months].map(([month, list]) => ({ month, scans: list }));
}

/** One sum for each currency. */
export function sumOf(scans: readonly Scan[]): readonly Sum[] {
  const amounts = new Map<string | null, number[]>();
  scans.forEach(({ receipt }) => {
    if (receipt?.total != null) amounts.set(receipt.currency, [...(amounts.get(receipt.currency) ?? []), receipt.total]);
  });
  return [...amounts].map(([currency, list]) => ({ currency, total: addUp(list, currency) })).sort((a, b) => (a.currency ?? "").localeCompare(b.currency ?? ""));
}

/** Other receipts with the same shop, day and total. Two bus tickets can look alike too, so the person decides. */
export function copiesOf(scan: Scan, scans: readonly Scan[]): readonly Scan[] {
  const shop = ({ title }: Scan): string => title.trim().toLowerCase();
  const { receipt } = scan;
  if (!receipt?.date || receipt.total === null || receipt.counted) return [];
  return scans.filter((other) => other.id !== scan.id && other.kind === "receipt" && other.receipt && !other.receipt.counted && other.receipt.date === receipt.date && other.receipt.total === receipt.total && other.receipt.currency === receipt.currency && shop(other) === shop(scan));
}

/** A spreadsheet runs text that starts like a formula, so that text gets a mark in front. */
function cell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The mark at the start tells Excel that names may have accents. */
export function receiptsCsv(scans: readonly Scan[]): string {
  const rows = [...scans].sort(oldestFirst).map(({ title, receipt }) => [title, receipt?.date ?? "", receipt?.total == null ? "" : plainAmount(receipt.total, receipt.currency), receipt?.currency ?? ""]);
  return `\uFEFF${[["Shop", "Date", "Total", "Currency"], ...rows].map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}
