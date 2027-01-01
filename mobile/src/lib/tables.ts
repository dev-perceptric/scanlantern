// Finds tables by how their words line up, for Excel and Word files.
import type { Word } from "./types";

export interface Table {
  readonly top: number;
  readonly bottom: number;
  readonly rows: readonly (readonly string[])[];
}

interface Cell {
  readonly text: string;
  readonly left: number;
  readonly right: number;
}

interface TableRow {
  readonly top: number;
  readonly bottom: number;
  readonly cells: readonly Cell[];
}

/** A space this wide, next to the height of the letters, starts a new column. */
const COLUMN_GAP = 1.1;
/** Rows further apart than this, next to their height, don't belong together. */
const ROW_GAP = 2.5;
const MIN_ROWS = 3;
/** Cells with more letters than this are columns of text, as in a newspaper. */
const MAX_LETTERS = 32;

const middle = ({ y, h }: Word): number => y + h / 2;

function rowsIn(words: readonly Word[]): readonly TableRow[] {
  const rows: Word[][] = [];
  for (const word of [...words].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    if (row && middle(word) - middle(row[0]) < Math.min(row[0].h, word.h) / 2) row.push(word);
    else rows.push([word]);
  }
  return rows.map((row) => {
    const cells: Cell[] = [];
    for (const { text, x, w, h } of row.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1);
      if (last && x - last.right < h * COLUMN_GAP) cells[cells.length - 1] = { text: `${last.text} ${text}`, left: last.left, right: x + w };
      else cells.push({ text, left: x, right: x + w });
    }
    return { top: Math.min(...row.map(({ y }) => y)), bottom: Math.max(...row.map(({ y, h }) => y + h)), cells };
  });
}

/** Puts each cell in the column it sits under. The fullest rows decide where the columns are. */
function asTable(rows: readonly TableRow[]): Table | null {
  const most = Math.max(...rows.map(({ cells }) => cells.length));
  const columns = Array.from({ length: most }, (_, index) => {
    const own = rows.filter(({ cells }) => cells.length === most).map(({ cells }) => cells[index]);
    return { left: Math.min(...own.map(({ left }) => left)), right: Math.max(...own.map(({ right }) => right)) };
  });
  // Columns that run into each other were never columns.
  if (columns.some(({ left }, index) => index > 0 && left < columns[index - 1].right)) return null;
  const all = rows.flatMap(({ cells }) => cells);
  if (all.reduce((sum, { text }) => sum + text.length, 0) / all.length > MAX_LETTERS) return null;
  const distance = ({ left, right }: Cell, column: (typeof columns)[number]): number => Math.max(column.left - right, left - column.right, 0) * 10 + Math.abs(left + right - column.left - column.right) / 2;
  const filled = rows.map(({ cells }) => {
    const texts = columns.map((): string[] => []);
    for (const cell of cells) texts[columns.reduce((best, column, index) => (distance(cell, column) < distance(cell, columns[best]) ? index : best), 0)].push(cell.text);
    return texts.map((parts) => parts.join(" "));
  });
  return { top: rows[0].top, bottom: rows[rows.length - 1].bottom, rows: filled };
}

export function tablesOn(words: readonly Word[]): readonly Table[] {
  const groups: TableRow[][] = [[]];
  for (const row of rowsIn(words)) {
    const group = groups[groups.length - 1];
    const last = group.at(-1);
    if (row.cells.length < 2) groups.push([]);
    else if (last && row.top - last.bottom > (last.bottom - last.top) * ROW_GAP) groups.push([row]);
    else group.push(row);
  }
  return groups.filter((group) => group.length >= MIN_ROWS).flatMap((group) => asTable(group) ?? []);
}

/** A number a spreadsheet can count with, or null when the text may mean something else, such as "0012" or "1.900". */
export function numberIn(text: string): number | null {
  if (/^-?(0|[1-9]\d{0,2}(,\d{3})*|[1-9]\d*)(\.\d+)?$/.test(text) && !/^-?\d{1,3}\.\d{3}$/.test(text)) return Number(text.replace(/,/g, ""));
  if (/^-?(0|[1-9]\d{0,2}(\.\d{3})*|[1-9]\d*),\d{1,2}$/.test(text)) return Number(text.replace(/\./g, "").replace(",", "."));
  return null;
}
