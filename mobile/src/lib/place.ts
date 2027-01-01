// Placing things on a page: signatures, dates, text and check marks. No React Native here, so tests can run it.
import { overlaps } from "./page";
import type { Box, Ink, Item, Label, Page, Point } from "./types";

type Shape = Pick<Page, "width" | "height">;

const clamp = (value: number, max: number): number => Math.min(Math.max(0, value), Math.max(0, max));

/** Moves a box, and keeps it on the page. */
export const shiftBox = (box: Box, by: Point): Box => ({ ...box, x: clamp(box.x + by.x, 1 - box.w), y: clamp(box.y + by.y, 1 - box.h) });

const MIN_SHARE = 0.015;
/** Makes a box larger or smaller around its middle, without leaving the page. */
export function scaleBox(box: Box, by: number): Box {
  const factor = Math.max(Math.min(by, 1 / box.w, 1 / box.h), MIN_SHARE / Math.max(box.w, box.h));
  const [w, h] = [box.w * factor, box.h * factor];
  return { w, h, x: clamp(box.x + (box.w - w) / 2, 1 - w), y: clamp(box.y + (box.h - h) / 2, 1 - h) };
}

/** Which box a finger means: the picked one first, then the one on top. */
export function hitAt(boxes: readonly Box[], { x, y }: Point, reach: Point, first: number | null): number | null {
  const near = (index: number): boolean => {
    const box = boxes[index];
    return box !== undefined && x > box.x - reach.x && x < box.x + box.w + reach.x && y > box.y - reach.y && y < box.y + box.h + reach.y;
  };
  if (first !== null && near(first)) return first;
  for (let index = boxes.length - 1; index >= 0; index -= 1) if (near(index)) return index;
  return null;
}

/** Rough letter widths of the phone's font, as shares of its size. The box only has to be close, since the text is fitted to it. */
const widthOf = (text: string): number => [...text].reduce((sum, letter) => sum + (/[ilIjt.,:;'|! ]/.test(letter) ? 0.3 : /[mwMW@]/.test(letter) ? 0.88 : /\p{Lu}|\p{Script=Han}/u.test(letter) ? 0.7 : 0.57), 0);
/** The height of a line, next to the size of its letters. */
const LINE = 1.2;
const TEXT_SHARE = 0.022;
const MAX_TEXT = 0.9;

/** Typed text, as tall as ordinary print, with its left edge where it was put. */
export function placeText(text: string, spot: Point, page: Shape): Label {
  const wide = (h: number): number => (((h * page.height) / LINE) * widthOf(text)) / page.width;
  const h = Math.min(TEXT_SHARE, (TEXT_SHARE * MAX_TEXT) / wide(TEXT_SHARE));
  return { type: "text", text, turn: 0, box: shiftBox({ x: spot.x, y: spot.y - h / 2, w: wide(h), h }, { x: 0, y: 0 }) };
}

const CHECK: readonly Point[] = [{ x: 0, y: 0.55 }, { x: 0.36, y: 1 }, { x: 1, y: 0 }];
const CROSS: readonly (readonly Point[])[] = [[{ x: 0, y: 0 }, { x: 1, y: 1 }], [{ x: 1, y: 0 }, { x: 0, y: 1 }]];
const SIGN_SHARE = 0.03;

/** A check mark or a cross for a form. */
export function placeSign(sign: "check" | "cross", spot: Point, page: Shape): Ink {
  const w = SIGN_SHARE;
  const h = (w * page.width) / page.height;
  return { type: "ink", strokes: sign === "check" ? [CHECK] : CROSS, box: shiftBox({ x: spot.x - w / 2, y: spot.y - h / 2, w, h }, { x: 0, y: 0 }) };
}

const SPOTS: readonly number[] = Array.from({ length: 17 }, (_, index) => 0.1 + index * 0.05);
const ROOM = { w: 0.4, h: 0.04 } as const;

/** An empty spot for the next thing, as close to the middle as there is one. */
export function freeSpot({ words, marks }: Pick<Page, "words" | "marks">, items: readonly Item[]): Point {
  const taken = [...words, ...marks, ...items.map(({ box }) => box)];
  const spots = SPOTS.flatMap((y) => [0.3, 0.1, 0.55].map((x) => ({ x, y }))).sort((a, b) => Math.abs(a.y - 0.5) - Math.abs(b.y - 0.5));
  return spots.find(({ x, y }) => !taken.some((box) => overlaps(box, { x: x - 0.02, y: y - ROOM.h / 2, ...ROOM }))) ?? { x: 0.3, y: 0.5 };
}
