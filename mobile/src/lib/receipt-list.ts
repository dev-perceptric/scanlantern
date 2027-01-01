// The receipts list: months, totals and the spreadsheet.
import { csv } from "./csv";
import { addUp, money, plainAmount } from "./money";
import { dayKey } from "./receipt";
import { CATEGORIES, type Category, type Scan } from "./types";

export const CATEGORY_NAME: Readonly<Record<Category, string>> = { food: "Food and drinks", groceries: "Groceries", travel: "Travel", fuel: "Fuel", lodging: "Places to stay", office: "Office", health: "Health", shopping: "Shopping", other: "Other" };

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

export function receiptsCsv(scans: readonly Scan[]): string {
  const rows = [...scans].sort(oldestFirst).map(({ title, receipt, folder }) => [title, receipt?.date ?? "", receipt?.total == null ? "" : plainAmount(receipt.total, receipt.currency), receipt?.currency ?? "", receipt?.tax == null ? "" : plainAmount(receipt.tax, receipt.currency), receipt?.category ? CATEGORY_NAME[receipt.category] : "", folder ?? ""]);
  return csv([["Shop", "Date", "Total", "Currency", "Tax", "Category", "Folder"], ...rows]);
}

export interface ReportRow {
  readonly left: string;
  readonly right: string;
  readonly strong: boolean;
}

export interface Report {
  readonly title: string;
  readonly subtitle: string;
  readonly rows: readonly ReportRow[];
}

const day = (key: string): string => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const amounts = (sums: readonly Sum[]): string => sums.map(({ total, currency }) => money(total, currency)).join(" + ");

/** The first page of a report: every receipt, then what each category adds up to. */
export function reportOf(scans: readonly Scan[], title: string): Report {
  const sorted = [...scans].sort(oldestFirst);
  const row = (left: string, right: string, strong = false): ReportRow => ({ left, right, strong });
  const [first, last] = [receiptDay(sorted[0]), receiptDay(sorted[sorted.length - 1])];
  const of = (category: Category | null): readonly Scan[] => sorted.filter(({ receipt }) => (receipt?.category ?? null) === category);
  const taxed = sorted.flatMap((scan) => (scan.receipt?.tax == null ? [] : [{ ...scan, receipt: { ...scan.receipt, total: scan.receipt.tax } }]));
  const groups = [...CATEGORIES, null].flatMap((category) => (sumOf(of(category)).length ? [row(category ? CATEGORY_NAME[category] : "No category", amounts(sumOf(of(category))))] : []));
  return {
    title,
    subtitle: first === last ? day(first) : `${day(first)} to ${day(last)}`,
    rows: [
      ...sorted.map((scan) => row(`${receiptDay(scan)}, ${scan.title}`, scan.receipt?.total == null ? "No total" : money(scan.receipt.total, scan.receipt.currency))),
      row("By category", "", true),
      ...groups,
      ...(taxed.length ? [row("Tax", amounts(sumOf(taxed)))] : []),
      row("Total", amounts(sumOf(sorted)), true),
    ],
  };
}
