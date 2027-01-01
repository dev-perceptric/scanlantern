// The last look at a file before it leaves the app.
import { hiddenWords, overlaps, wordList } from "./page";
import type { Page, Word } from "./types";

/** Words the phone can still read where a black box should be. What you put on top of a box yourself is fine. */
export const readableUnder = ({ marks, items }: Pick<Page, "marks" | "items">, seen: readonly Word[]): readonly Word[] =>
  seen.filter((word) => {
    const middle = { x: word.x + word.w / 2, y: word.y + word.h / 2, w: 0, h: 0 };
    return marks.some((mark) => overlaps(mark, middle)) && !items.some(({ box }) => overlaps(box, word));
  });

/** Blacked-out words that are still in the file's own text. */
export function leakedText(pages: readonly Pick<Page, "words" | "marks">[], text: string): readonly string[] {
  const inside = new Set(wordList(text));
  return [...hiddenWords(pages)].filter((word) => inside.has(word));
}
