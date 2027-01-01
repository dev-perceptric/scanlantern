// Finds details people often want to hide before sharing. It only suggests: nothing is hidden on its own.
import { overlaps, shareableWords } from "./page";
import type { Box, Page, Word } from "./types";

export const DETAIL_TYPES = ["card", "account", "tax", "id", "birth", "email", "phone"] as const;
export type DetailType = (typeof DETAIL_TYPES)[number];

export interface Detail {
  readonly type: DetailType;
  readonly text: string;
  /** Which page it's on, counted from 0. */
  readonly page: number;
  readonly boxes: readonly Box[];
}

type Words = Pick<Page, "words" | "marks">;
type Spot = readonly [start: number, end: number];
type Finder = readonly [type: DetailType, find: (line: string) => readonly Spot[]];

const CARD = /(?<![\d.])\d(?:[ -]?\d){12,18}(?![\d.]?\d)/g;
const TAX = /(?<![\d-])(?!000|666|9)\d{3}-\d{2}-\d{4}(?![\d-])/g;
const EMAIL = /[^\s@<>()]+@[^\s@]+\.\p{L}{2,}/gu;
const PHONE = /(?<![\d+])(?:\+\d{1,3}[ .-]?(?:\(?\d{1,4}\)?[ .-]?){2,5}\d{2,4}|\(\d{3}\) ?\d{3}[ .-]\d{4}|\d{3}-\d{3}-\d{4})(?!\d)/g;
const DATE = String.raw`\d{1,4}[./-] ?\d{1,2}[./-] ?\d{1,4}|\d{1,2}\.? \p{L}{3,9}\.? \d{4}|\p{L}{3,9}\.? \d{1,2},? \d{4}`;
const NUMBER = String.raw`[A-Z]{0,3}\d[A-Z\d-]*(?: [A-Z]{0,2}\d[A-Z\d-]*)*`;
const SIGN = String.raw`(?:number|no\.?|nr\.?|n°|#)`;
const ACCOUNT_LABEL = String.raw`(?:\b(?:account|acct\.?|a\/c|konto|compte|cuenta|routing|sort code|iban)\b)`;
const ID_LABEL = String.raw`(?:\b(?:passport|driver'?s? licen[cs]e|driving licen[cs]e|licen[cs]e|identity|id|id card|document|social security|insurance|policy|member|patient|medicare|nhs|tax)\b)`;
const BIRTH_LABEL = String.raw`(?:\b(?:date of birth|birth ?date|born(?: on)?|dob|d\.o\.b\.?|geburtsdatum|date de naissance|fecha de nacimiento|ngày sinh)(?![\p{L}]))`;

const spots = (line: string, pattern: RegExp): readonly Spot[] => [...line.matchAll(pattern)].map(({ index, 0: text }) => [index, index + text.length]);
const digits = (text: string): string => text.replace(/\D/g, "");

/** Card numbers end in a digit that checks the rest (Luhn). */
function isCard(number: string): boolean {
  const sum = [...number].reverse().reduce((total, char, index) => {
    const value = Number(char) * (index % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0 && !/^(\d)\1+$/.test(number);
}

const IBAN_MIN = 15;
const IBAN_MAX = 34;
/** International account numbers carry two check digits (ISO 7064). */
const isIban = (text: string): boolean =>
  [...(text.slice(4) + text.slice(0, 4))].reduce((rest, char) => Number(`${rest}${parseInt(char, 36)}`) % 97, 0) === 1;

function ibans(line: string): readonly Spot[] {
  return spots(line, /\b[A-Z]{2}\d{2}(?= ?[A-Z0-9])/g).flatMap(([start]) => {
    let text = "";
    for (const { index, 0: part } of line.slice(start).matchAll(/\S+/g)) {
      text += part;
      if (text.length > IBAN_MAX || !/^[A-Z0-9]+$/.test(text)) return [];
      if (text.length >= IBAN_MIN && isIban(text)) return [[start, start + index + part.length] as const];
    }
    return [];
  });
}

const MIN_DIGITS = 5;
/** A value right after its label, such as "Account number 0012 3456". */
const labelled = (label: string, value: string, sign: boolean) => (line: string): readonly Spot[] =>
  [...line.matchAll(new RegExp(`${label}${sign ? `\\s*${SIGN}?` : ""}\\s*[:#]?\\s*(?<value>${value})`, "giu"))].flatMap(({ index, 0: all, groups }) => {
    const text = groups?.value ?? "";
    return digits(text).length >= MIN_DIGITS ? [[index + all.length - text.length, index + all.length] as const] : [];
  });

/** IDs often say no more than "No" in front of their number, or nothing at all. */
const bareNumber = (line: string): readonly Spot[] => [...line.matchAll(/(?<![\p{L}\d./-])(?=[A-Z\d-]*\d[A-Z\d-]*)[A-Z\d][A-Z\d-]{5,}(?![\p{L}\d./-])/gu)].flatMap(({ index, 0: text }) => (digits(text).length >= MIN_DIGITS ? [[index, index + text.length] as const] : []));

const MRZ_LENGTH = 24;
const mrzLine = (line: string): readonly Spot[] => {
  const text = line.replace(/\s/g, "").replace(/«/g, "<<");
  return text.length >= MRZ_LENGTH && text.includes("<<") && /^[A-Z0-9<]+$/.test(text) ? [[0, line.length]] : [];
};

const FINDERS: readonly Finder[] = [
  ["id", mrzLine],
  ["email", (line) => spots(line, EMAIL)],
  ["account", ibans],
  ["card", (line) => spots(line, CARD).filter(([start, end]) => isCard(digits(line.slice(start, end))))],
  ["tax", (line) => spots(line, TAX)],
  ["birth", labelled(BIRTH_LABEL, DATE, false)],
  ["account", labelled(ACCOUNT_LABEL, NUMBER, true)],
  ["id", labelled(ID_LABEL, NUMBER, true)],
  ["phone", (line) => spots(line, PHONE)],
];

/** Labels that stand alone, with the value on the line under them, as on many ID cards. */
const ALONE: readonly (readonly [DetailType, RegExp, RegExp])[] = [
  ["birth", new RegExp(`${BIRTH_LABEL}\\s*:?$`, "iu"), new RegExp(`^(?:${DATE})`, "iu")],
  ["account", new RegExp(`${ACCOUNT_LABEL}\\s*${SIGN}?\\s*:?$`, "iu"), new RegExp(`^${NUMBER}`, "iu")],
  ["id", new RegExp(`${ID_LABEL}\\s*${SIGN}?\\s*:?$`, "iu"), new RegExp(`^${NUMBER}`, "iu")],
];
const BELOW = 3;

const text = (words: readonly Word[]): string => words.map((word) => word.text).join(" ");

/** The words that a part of the line covers. */
function wordsAt(words: readonly Word[], [start, end]: Spot): readonly Word[] {
  let at = 0;
  return words.filter((word) => {
    const from = at;
    at += word.text.length + 1;
    return from < end && from + word.text.length > start;
  });
}

const around = (boxes: readonly Box[]): Box => {
  const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
};

function onPage(page: Words, number: number, isId: boolean): readonly Detail[] {
  const lines = new Map<number, Word[]>();
  shareableWords(page).forEach((word) => lines.set(word.line, [...(lines.get(word.line) ?? []), word]));
  const all = [...lines.values()];
  const finders: readonly Finder[] = isId ? [...FINDERS, ["id", bareNumber]] : FINDERS;
  const taken = new Set<Word>();
  const found: (Detail & { readonly first: Word })[] = [];
  const add = (type: DetailType, words: readonly Word[]): void => {
    if (!words.length || words.some((word) => taken.has(word))) return;
    words.forEach((word) => taken.add(word));
    found.push({ type, text: text(words), page: number, boxes: [around(words)], first: words[0] });
  };
  for (const words of all) for (const [type, find] of finders) for (const spot of find(text(words))) add(type, wordsAt(words, spot));
  for (const words of all) {
    for (const [type, label, value] of ALONE) {
      if (!label.test(text(words))) continue;
      const box = around(words);
      const below = all.find((other) => other !== words && other[0].y > box.y && other[0].y - box.y < box.h * BELOW && overlaps({ ...around(other), y: 0, h: 1 }, { ...box, y: 0, h: 1 }));
      const match = below && value.exec(text(below));
      if (match && digits(match[0]).length >= MIN_DIGITS) add(type, wordsAt(below, [0, match[0].length]));
    }
  }
  const order = [...page.words];
  return found.sort((a, b) => order.indexOf(a.first) - order.indexOf(b.first)).map(({ first: _first, ...detail }) => detail);
}

export const findPrivate = (pages: readonly Words[], isId = false): readonly Detail[] => pages.flatMap((page, index) => onPage(page, index, isId));

const PAD = 0.003;
/** The page's black boxes with one more over this detail, slightly larger than its letters. */
export const withHidden = (marks: readonly Box[], { boxes }: Detail): readonly Box[] => [...marks, ...boxes.map(({ x, y, w, h }) => ({ x: Math.max(0, x - PAD), y: Math.max(0, y - PAD), w: Math.min(1, x + w + PAD) - Math.max(0, x - PAD), h: Math.min(1, y + h + PAD) - Math.max(0, y - PAD) }))];
