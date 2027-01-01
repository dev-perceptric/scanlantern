// Working with pages: their text, black boxes and turning. No React Native here, so tests can run it.
import type { Box, Code, Page, Scan, Signature, Word } from "./types";

export const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The words that may leave the app: any word a black box touches is left out. */
export const shareableWords = ({ words, marks }: Pick<Page, "words" | "marks">): readonly Word[] => words.filter((word) => !marks.some((mark) => overlaps(mark, word)));

/** Each code once, without the blacked-out ones. */
export function codesOf({ codes, pages }: Pick<Scan, "codes" | "pages">): readonly Code[] {
  const onPages = pages.flatMap((page) => page.codes.filter((code) => !page.marks.some((mark) => overlaps(mark, code))));
  return [...new Map([...codes, ...onPages].map(({ value, format }) => [value, { value, format }])).values()];
}

export function linesOf(words: readonly Word[]): readonly string[] {
  const lines = new Map<number, string[]>();
  words.forEach(({ line, text }) => lines.set(line, [...(lines.get(line) ?? []), text]));
  return [...lines.values()].map((parts) => parts.join(" "));
}

export const pageText = (page: Pick<Page, "words" | "marks">): string => linesOf(shareableWords(page)).join("\n");

export const textOf = (scan: Scan): string => scan.pages.map(pageText).filter(Boolean).join("\n\n");

export interface Line {
  readonly text: string;
  readonly x: number;
  readonly right: number;
  readonly top: number;
  readonly height: number;
}

/** Each line with its place on the page, in reading order. */
export function linePlaces(words: readonly Word[]): readonly Line[] {
  const lines = new Map<number, Word[]>();
  words.forEach((word) => lines.set(word.line, [...(lines.get(word.line) ?? []), word]));
  return [...lines.values()].map((line) => ({
    text: line.map(({ text }) => text).join(" "),
    x: Math.min(...line.map(({ x }) => x)),
    right: Math.max(...line.map(({ x, w }) => x + w)),
    top: line.reduce((sum, { y }) => sum + y, 0) / line.length,
    height: Math.max(...line.map(({ h }) => h)),
  }));
}

/** Text in all capitals, made easier to read. */
export const calmCase = (text: string): string => (text === text.toUpperCase() ? text.charAt(0) + text.slice(1).toLowerCase() : text);

/** Where a box ends up after the page turns a quarter to the right. */
export const rotateBox = ({ x, y, w, h }: Box): Box => ({ x: 1 - y - h, y: x, w: h, h: w });

export const rotateSignature = ({ box, strokes }: Signature): Signature => ({ box: rotateBox(box), strokes: strokes.map((stroke) => stroke.map(({ x, y }) => ({ x: 1 - y, y: x }))) });

export function move<T>(items: readonly T[], from: number, by: -1 | 1): readonly T[] {
  const to = from + by;
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
