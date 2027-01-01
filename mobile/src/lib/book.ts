// Cutting a photo of an open book into its two pages.
import { pointOn } from "./shape";
import type { Corners, Word } from "./types";

const MIDDLE = 0.5;
/** The fold is somewhere around the middle. */
const [FROM, TO] = [0.3, 0.7];
const STEPS = 200;
/** A heading or a page number may cross the fold, so a few words are allowed there. */
const FEW = 0.05;

/** Where the fold is, from left to right: the middle of the widest gap between two columns of text. */
export function foldOf(words: readonly Word[]): number {
  const isFree = (x: number): boolean => words.filter((word) => word.x < x && word.x + word.w > x).length <= words.length * FEW;
  let [best, start, width] = [MIDDLE, -1, 0];
  for (let step = 0; step <= STEPS; step += 1) {
    const x = FROM + ((TO - FROM) * step) / STEPS;
    if (!isFree(x)) start = -1;
    else if (start < 0) start = x;
    // A gap that runs on past the middle part has no second column, so it says nothing.
    const ends = start > FROM && !isFree(x + (TO - FROM) / STEPS) && step < STEPS;
    if (ends && x - start > width) [best, width] = [(start + x) / 2, x - start];
  }
  return best;
}

/** The left and the right page, as corners in the same photo. */
export function halves(corners: Corners, fold: number): readonly [Corners, Corners] {
  const [top, bottom] = [pointOn(corners, { x: fold, y: 0 }), pointOn(corners, { x: fold, y: 1 })];
  return [[corners[0], top, bottom, corners[3]], [top, corners[1], corners[2], bottom]];
}
