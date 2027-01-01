// Turns the lines on a page into paragraphs, for Word files and translation.
import { linePlaces, type Line } from "./page";
import type { Box, Word } from "./types";

export interface Paragraph {
  readonly text: string;
  readonly heading: boolean;
}

/** Text that goes over a part of a page. */
export interface Patch {
  readonly text: string;
  readonly box: Box;
}

const HEADING = 1.35;
/** How far apart the lines of one paragraph can be, next to their height. */
const MAX_GAP = 0.9;
const SAME_HEIGHT = 0.3;
const SAME_START = 0.03;
/** A line that stops before this share of the longest one ends its paragraph. */
const FULL_LINE = 0.85;
const LIST_ITEM = /^([-•*–]|\d+[.)]|[a-z][.)])\s/i;
const NO_SPACES = /[\u3040-\u30ff\u4e00-\u9fff]/;

function join(before: string, after: string): string {
  if (/\p{Ll}-$/u.test(before) && /^\p{Ll}/u.test(after)) return before.slice(0, -1) + after; // a word split over two lines
  return NO_SPACES.test(before.slice(-1)) && NO_SPACES.test(after[0]) ? before + after : `${before} ${after}`;
}

const middle = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

function around(box: Box, line: Line): Box {
  const [x, y] = [Math.min(box.x, line.x), Math.min(box.y, line.top)];
  return { x, y, w: Math.max(box.x + box.w, line.right) - x, h: Math.max(box.y + box.h, line.top + line.height) - y };
}

/** The paragraphs on a page, each with its place. */
export function placedParagraphs(words: readonly Word[]): readonly (Paragraph & Patch)[] {
  const lines = linePlaces(words);
  const usual = middle(lines.map(({ height }) => height));
  const edge = Math.max(0, ...lines.map(({ right }) => right));
  const done: { text: string; last: Line; box: Box }[] = [];
  for (const line of lines) {
    const open = done.at(-1);
    const last = open?.last;
    const gap = last ? line.top - (last.top + last.height) : 0;
    const same =
      last &&
      gap > -last.height / 2 &&
      gap < last.height * MAX_GAP &&
      Math.abs(line.height - last.height) < last.height * SAME_HEIGHT &&
      Math.abs(line.x - last.x) < SAME_START &&
      last.right > edge * FULL_LINE &&
      !LIST_ITEM.test(line.text);
    if (open && same) {
      open.text = join(open.text, line.text);
      open.last = line;
      open.box = around(open.box, line);
    } else done.push({ text: line.text, last: line, box: { x: line.x, y: line.top, w: line.right - line.x, h: line.height } });
  }
  return done.map(({ text, last, box }) => ({ text, box, heading: lines.length > 1 && last.height > usual * HEADING }));
}

export const paragraphsOf = (words: readonly Word[]): readonly Paragraph[] => placedParagraphs(words).map(({ text, heading }) => ({ text, heading }));
