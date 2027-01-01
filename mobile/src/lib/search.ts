// Finding scans by name, text, codes and dates.
import { codesOf, textOf } from "./page";
import type { Scan } from "./types";

/** Letters that don't split into a plain letter and an accent. */
const LETTERS: Readonly<Record<string, string>> = { đ: "d", ð: "d", ł: "l", ø: "o", ß: "ss", æ: "ae", œ: "oe", ı: "i", þ: "th" };
const plain = (text: string): string => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[đðłøßæœıþ]/g, (letter) => LETTERS[letter]);

const LANGUAGES = [undefined, "en"] as const;
/** A day in the ways people type it, in the phone's language and in English. */
const dayText = (at: Date): string => LANGUAGES.flatMap((language) => (["short", "long"] as const).map((month) => at.toLocaleDateString(language, { day: "numeric", month, year: "numeric" }))).join(" ");

interface Searchable {
  readonly text: string;
  readonly words: ReadonlySet<string>;
}

/** Scans never change in place, so each one is prepared once. */
const prepared = new WeakMap<Scan, Searchable>();

function searchable(scan: Scan): Searchable {
  const known = prepared.get(scan);
  if (known) return known;
  const day = scan.receipt?.date;
  const own = plain([scan.title, textOf(scan), ...codesOf(scan).map((code) => code.value)].join("\n"));
  const dates = plain([dayText(new Date(scan.createdAt)), day ? `${day} ${dayText(new Date(`${day}T12:00:00`))}` : ""].join("\n"));
  // "12-345" is also found as "12345".
  const joined = own.match(/\d+(?:[-./ ]\d+)+/g)?.map((number) => number.replace(/\D/g, "")) ?? [];
  const made = { text: [own, dates, ...joined].join("\n"), words: new Set(own.match(/[\p{L}\p{N}]+/gu) ?? []) };
  prepared.set(scan, made);
  return made;
}

const wordsIn = (query: string): readonly string[] => plain(query).split(/[\s,]+/).filter(Boolean);

/** True when every typed word is somewhere in the name, the page text, the codes or the dates. */
export function matches(scan: Scan, query: string): boolean {
  const { text } = searchable(scan);
  return wordsIn(query).every((word) => text.includes(word));
}

const MIN_TYPO = 5;
const LONG_WORD = 9;

/** Whether two words are at most this many slips apart: a letter missing, added, wrong, or swapped with the next one. */
function close(a: string, b: string, slips: number): boolean {
  if (a === b) return true;
  if (slips === 0 || Math.abs(a.length - b.length) > slips) return false;
  let at = 0;
  while (a[at] === b[at]) at += 1;
  const [restA, restB] = [a.slice(at), b.slice(at)];
  const swapped = restA.length > 1 && restA[0] === restB[1] && restA[1] === restB[0];
  return close(restA.slice(1), restB.slice(1), slips - 1) || close(restA.slice(1), restB, slips - 1) || close(restA, restB.slice(1), slips - 1) || (swapped && close(restA.slice(2), restB.slice(2), slips - 1));
}

function nearly(scan: Scan, typed: readonly string[]): boolean {
  const { text, words } = searchable(scan);
  return typed.every((word) => {
    if (text.includes(word)) return true;
    if (word.length < MIN_TYPO) return false;
    const slips = word.length >= LONG_WORD ? 2 : 1;
    for (const known of words) if (close(word, known, slips)) return true;
    return false;
  });
}

/** The scans that match. When none do, small typos are forgiven. */
export function findScans(scans: readonly Scan[], query: string): readonly Scan[] {
  const exact = scans.filter((scan) => matches(scan, query));
  return exact.length ? exact : scans.filter((scan) => nearly(scan, wordsIn(query)));
}
