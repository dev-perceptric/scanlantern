/** Spreadsheet apps run a cell that starts with one of these as a formula. */
const FORMULA_STARTS = ["=", "+", "-", "@", "\t", "\r"] as const;
const NEEDS_QUOTES = [",", '"', "\n", "\r"] as const;

/** One CSV cell: formula starts get a leading quote mark, and quotes are doubled. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_STARTS.some((start) => text.startsWith(start)) ? `'${text}` : text;
  return NEEDS_QUOTES.some((mark) => safe.includes(mark)) ? `"${safe.split('"').join('""')}"` : safe;
}

export const csvLine = (cells: readonly (string | number | boolean | null | undefined)[]): string => cells.map(csvCell).join(",");

/** A whole CSV file, CRLF line ends as RFC 4180 asks. */
export const csvFile = (rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string => `${rows.map(csvLine).join("\r\n")}\r\n`;
