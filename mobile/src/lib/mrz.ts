// The lines of letters and "<" at the bottom of passports and on the back of many ID cards (ICAO document 9303).

export interface Mrz {
  readonly type: "passport" | "card";
}

const WEIGHTS = [7, 3, 1] as const;
const MODULUS = 10;
const LETTER_OFFSET = 55;
/** Shorter than any real line, because the camera often drops a few "<" at the end. */
const MIN_LENGTH = 24;

/** Letters the camera mixes up with digits. */
const DIGIT: Readonly<Record<string, string>> = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", G: "6", B: "8" };
export const asDigits = (text: string): string => text.replace(/[A-Z]/g, (letter) => DIGIT[letter] ?? letter);

const valueOf = (char: string): number => {
  if (char === "<") return 0;
  return /\d/.test(char) ? Number(char) : char.charCodeAt(0) - LETTER_OFFSET;
};

export const checks = (text: string, digit: string): boolean => [...text].reduce((sum, char, index) => sum + valueOf(char) * WEIGHTS[index % WEIGHTS.length], 0) % MODULUS === Number(digit);

/** Birth and expiry dates both carry a check digit. Two matches are very unlikely in ordinary text. */
const datesCheck = (line: string, birth: number, expiry: number): boolean => {
  const date = (at: number): boolean => {
    const digits = asDigits(line.slice(at, at + 7));
    return /^\d{7}$/.test(digits) && checks(digits.slice(0, 6), digits[6]);
  };
  return date(birth) && date(expiry);
};

/** The first line: a letter for the kind of document, its country, then names or a number padded with "<". */
const PASSPORT_TOP = /^P[A-Z<][A-Z0]{1,3}<{0,2}[A-Z]+<.*<<</;
const CARD_TOP = /^[IAC][A-Z<][A-Z0]{1,3}<{0,2}[A-Z0-9]{5,}.*<<</;

/** The lines that can belong to the code, tidied up. */
export const mrzLines = (lines: readonly string[]): readonly string[] => lines.map((line) => line.replace(/\s/g, "").replace(/«/g, "<<").replace(/‹/g, "<").toUpperCase()).filter((line) => line.length >= MIN_LENGTH && /^[A-Z0-9<]+$/.test(line));

/** One clear line is enough. Missing a passport would show its name in the list, so a single misread character shouldn't matter. */
export function findMrz(lines: readonly string[]): Mrz | null {
  for (const line of mrzLines(lines)) {
    if (PASSPORT_TOP.test(line) || datesCheck(line, 13, 21)) return { type: "passport" };
    if (CARD_TOP.test(line) || datesCheck(line, 0, 8)) return { type: "card" };
  }
  return null;
}
