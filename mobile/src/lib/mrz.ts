// The lines of letters and "<" at the bottom of passports and on the back of many ID cards (ICAO document 9303).

export interface Mrz {
  readonly type: "passport" | "card";
}

const WEIGHTS = [7, 3, 1] as const;
const MODULUS = 10;
const LETTER_OFFSET = 55;
const PASSPORT_LENGTH = 44;
const CARD_LENGTH = 30;
const SMALL_LENGTH = 36;

const valueOf = (char: string): number => {
  if (char === "<") return 0;
  return /\d/.test(char) ? Number(char) : char.charCodeAt(0) - LETTER_OFFSET;
};

const checks = (text: string, digit: string): boolean => [...text].reduce((sum, char, index) => sum + valueOf(char) * WEIGHTS[index % WEIGHTS.length], 0) % MODULUS === Number(digit);

/** Birth and expiry dates both carry a check digit. Two matches are very unlikely in ordinary text. */
const datesCheck = (line: string, birth: number, expiry: number): boolean => {
  const date = (at: number): boolean => /^\d{7}$/.test(line.slice(at, at + 7)) && checks(line.slice(at, at + 6), line[at + 6]);
  return date(birth) && date(expiry);
};

export function findMrz(lines: readonly string[]): Mrz | null {
  const clean = lines.map((line) => line.replace(/\s/g, "").replace(/«/g, "<<").toUpperCase()).filter((line) => /^[A-Z0-9<]+$/.test(line));
  for (const line of clean) {
    if (line.length === PASSPORT_LENGTH && datesCheck(line, 13, 21)) return { type: "passport" };
    if (line.length === SMALL_LENGTH && datesCheck(line, 13, 21)) return { type: "card" };
    if (line.length === CARD_LENGTH && datesCheck(line, 0, 8)) return { type: "card" };
  }
  return null;
}
