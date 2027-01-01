// Correcting what the phone misread, while each word keeps its place on the page.
import { shareableWords } from "./page";
import type { Page, Word } from "./types";

/** Which words stay the same between two versions of a line, as pairs of places. */
function same(before: readonly string[], after: readonly string[]): readonly (readonly [number, number])[] {
  const best = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i -= 1) for (let j = after.length - 1; j >= 0; j -= 1) best[i][j] = before[i] === after[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < before.length && j < after.length; ) {
    if (before[i] === after[j]) pairs.push([i++, j++]);
    else if (best[i + 1][j] >= best[i][j + 1]) i += 1;
    else j += 1;
  }
  return pairs;
}

/** Puts words into the places of the ones they replace. Words that share a place split its width. */
function fill(places: readonly Word[], texts: readonly string[]): readonly Word[] {
  const shared = places.map((_, index) => texts.filter((_text, at) => Math.min(places.length - 1, Math.floor((at * places.length) / Math.max(texts.length, places.length))) === index));
  return places.flatMap((place, index) => {
    const total = shared[index].reduce((sum, text) => sum + text.length, 0);
    let before = 0;
    return shared[index].map((text) => {
      const x = place.x + (place.w * before) / total;
      before += text.length;
      return { ...place, text, x, w: (place.w * text.length) / total };
    });
  });
}

/** Changes one line. Blacked-out words in it stay hidden and aren't touched. An empty text removes the line. */
export function retypeLine(page: Pick<Page, "words" | "marks">, line: number, text: string): readonly Word[] {
  const old = shareableWords(page).filter((word) => word.line === line);
  if (!old.length) return page.words;
  const texts = text.split(/\s+/).filter(Boolean);
  const pairs = [...same(old.map((word) => word.text), texts), [old.length, texts.length] as const];
  const next: Word[] = [];
  let [i, j] = [0, 0];
  for (const [a, b] of pairs) {
    const added = texts.slice(j, b);
    if (added.length && a === i) {
      // Nothing was replaced here, so the new words share the place of a neighbor.
      const after = i === 0;
      const neighbor = after ? old[0] : next.pop();
      if (neighbor) next.push(...fill([neighbor], after ? [...added, neighbor.text] : [neighbor.text, ...added]));
      if (after && a < old.length) {
        [i, j] = [a + 1, b + 1];
        continue;
      }
    } else if (added.length) next.push(...fill(old.slice(i, a), added));
    if (a < old.length) next.push(old[a]);
    [i, j] = [a + 1, b + 1];
  }
  const first = page.words.indexOf(old[0]);
  const rest = page.words.filter((word) => !old.includes(word));
  const at = page.words.slice(0, first).filter((word) => !old.includes(word)).length;
  return [...rest.slice(0, at), ...next, ...rest.slice(at)];
}
