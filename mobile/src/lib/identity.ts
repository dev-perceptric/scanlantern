// Details from passports, ID cards and licences, and reminders before they run out.
import { linesOf, shareableWords } from "./page";
import { dayKey, readDate, type Years } from "./receipt";
import { asDigits, checks, mrzLines } from "./mrz";
import type { Expiry, Scan, Word } from "./types";

export interface Identity {
  readonly name: string | null;
  readonly number: string | null;
  /** Such as "1990-02-01". */
  readonly birth: string | null;
  readonly expires: string | null;
}

const DAY_MS = 86_400_000;
const YEARS_AHEAD = 20;
const BIRTHS: Years = { back: 120, ahead: 0 };

/** Six digits as a day. Births are in the past, and expiry dates close to now. */
function dayFrom(text: string, digit: string, isBirth: boolean, today: Date): string | null {
  const digits = asDigits(text);
  if (!/^\d{6}$/.test(digits) || !checks(digits, asDigits(digit))) return null;
  const year = Number(digits.slice(0, 2));
  const limit = (today.getFullYear() % 100) + (isBirth ? 0 : YEARS_AHEAD);
  return `${year > limit ? 1900 + year : 2000 + year}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
}

const capital = (word: string): string => word.charAt(0) + word.slice(1).toLowerCase();

function nameFrom(text: string): string | null {
  const [last = "", first = ""] = text.replace(/<+$/, "").split("<<");
  const name = `${first}<${last}`.split("<").filter(Boolean).map(capital).join(" ");
  return /\d/.test(name) ? null : name || null;
}

const numberFrom = (text: string, digit: string): string | null => (checks(text, asDigits(digit)) ? text.replace(/</g, "") || null : null);

function fromMrz(lines: readonly string[], today: Date): Identity | null {
  const at = lines.findIndex((line) => dayFrom(line.slice(13, 19), line[19] ?? "", true, today) !== null && dayFrom(line.slice(21, 27), line[27] ?? "", false, today) !== null);
  if (at >= 0) {
    const line = lines[at];
    return { name: at > 0 ? nameFrom(lines[at - 1].slice(5)) : null, number: numberFrom(line.slice(0, 9), line[9]), birth: dayFrom(line.slice(13, 19), line[19], true, today), expires: dayFrom(line.slice(21, 27), line[27], false, today) };
  }
  const dates = lines.findIndex((line) => dayFrom(line.slice(0, 6), line[6] ?? "", true, today) !== null && dayFrom(line.slice(8, 14), line[14] ?? "", false, today) !== null);
  if (dates < 0) return null;
  const [top, line, names] = [lines[dates - 1], lines[dates], lines[dates + 1]];
  return { name: names ? nameFrom(names) : null, number: top ? numberFrom(top.slice(5, 14), top[14]) : null, birth: dayFrom(line.slice(0, 6), line[6], true, today), expires: dayFrom(line.slice(8, 14), line[14], false, today) };
}

const EXPIRES = /\b(exp(?:iry|ires|iration|\.)?|valid (?:until|thru|through|to)|good thru|g[uü]ltig bis|date d'expiration|caducidad|v[aá]lid[oa] hasta|scadenza)\b|c[oó] gi[aá] tr[iị] đ[eế]n|^4b\b/i;
const BORN = /\b(dob|birth ?date|date of birth|born|geburtsdatum|geboren|naissance|nacimiento|nascita)\b|ng[aà]y sinh|^3\.? ?\d/i;

/** The date next to a label, or on the line under it. */
function labelled(lines: readonly string[], label: RegExp, region: string, today: Date, years: Years): string | null {
  for (const [index, line] of lines.entries()) {
    const found = label.exec(line);
    if (!found) continue;
    const date = readDate(line.slice(found.index), region, today, years) ?? (/\d{2}/.test(line.slice(found.index + found[0].length)) ? null : readDate(lines[index + 1] ?? "", region, today, years));
    if (date) return date;
  }
  return null;
}

/** What an ID says. Anything unclear is null. */
export function identityFrom(words: readonly Word[], region: string, today: Date): Identity {
  const lines = linesOf(words);
  const mrz = fromMrz(mrzLines(lines), today);
  return mrz ?? { name: null, number: null, birth: labelled(lines, BORN, region, today, BIRTHS), expires: labelled(lines, EXPIRES, region, today, { back: YEARS_AHEAD, ahead: YEARS_AHEAD }) };
}

/** The day an ID runs out: what the person typed, or what the page says. */
export const expiryOf = ({ expiry, pages }: Scan, region: string, today: Date): Expiry => expiry ?? { date: identityFrom(pages.flatMap(shareableWords), region, today).expires, remind: false };

export interface Reminder {
  readonly id: string;
  /** The day it shows up, in the morning. */
  readonly day: string;
  readonly title: string;
  readonly text: string;
}

const DAYS_BEFORE = [60, 7] as const;
/** iPhones keep at most 64 waiting notifications for an app. */
const MAX_REMINDERS = 60;

/** Anyone can see a notification on a locked phone, so these never say whose ID it is. */
export function remindersFor(scans: readonly Scan[], today: Date): readonly Reminder[] {
  return scans
    .flatMap(({ id, expiry }) => (expiry?.remind && expiry.date ? DAYS_BEFORE.map((days) => ({ id: `${id}-${days}`, days, day: dayKey(new Date(new Date(`${expiry.date}T12:00:00`).getTime() - days * DAY_MS)) })) : []))
    .filter(({ day }) => day > dayKey(today))
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, MAX_REMINDERS)
    .map(({ id, days, day }) => ({ id, day, title: "One of your IDs runs out soon", text: days > 7 ? "You have about two months left. Renewing can take a while, so now is a good time to start." : "You have one week left. Open ScanLantern to see which one." }));
}
