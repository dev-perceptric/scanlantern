/** Pages picked with text such as "1-3, 5", counted from 0. An empty text means every page, and null means the text doesn't fit. */
export function pagesIn(text: string, count: number): readonly number[] | null {
  if (!text.trim()) return Array.from({ length: count }, (_, index) => index);
  const picked = new Set<number>();
  for (const part of text.split(/[,;]/).filter((piece) => piece.trim())) {
    const match = /^\s*(\d{1,4})\s*(?:[-–]\s*(\d{1,4})\s*)?$/.exec(part);
    if (!match) return null;
    const [first, last] = [Number(match[1]), Number(match[2] ?? match[1])].sort((a, b) => a - b);
    if (first < 1 || last > count) return null;
    for (let page = first; page <= last; page += 1) picked.add(page - 1);
  }
  return picked.size ? [...picked].sort((a, b) => a - b) : null;
}
