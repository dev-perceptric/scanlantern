import type { Schedule } from "./plans";

/** When a target scans on its own. `start` is the first run as a wall-clock time in `timeZone`, like "2026-12-20T02:00". */
export interface ScheduleRule {
  readonly schedule: Schedule;
  readonly start: string;
  readonly timeZone: string;
}

interface WallTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;
const MONTHS_IN_YEAR = 12;
const MONTHS_IN_QUARTER = 3;
const MAX_DAY = 31;
const MAX_HOUR = 23;
const MAX_MINUTE = 59;
const SHORT_MONTH_END = 28;
const NOON = 12;
const DEFAULT_HOUR = 2;
const PAD = 2;
/** How many runs past the estimate to try. The estimate is never off by more than this. */
const LOOKAHEAD = 4;
/** The furthest ahead a first run can be set. */
export const MAX_START_DAYS = 366;
export const DEFAULT_TIME_ZONE = "UTC";

// Accepts a date and 24-hour time joined by "T": "2026-12-20T02:00" matches, "2026-12-20 2:00" doesn't.
// https://regex101.com/?flavor=javascript&regex=%5E%28%5Cd%7B4%7D%29-%28%5Cd%7B2%7D%29-%28%5Cd%7B2%7D%29T%28%5Cd%7B2%7D%29%3A%28%5Cd%7B2%7D%29%24&testString=2026-12-20T02%3A00%0A2026-12-20%202%3A00
const START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const DAY_STEP: Readonly<Partial<Record<Schedule, number>>> = { daily: 1, weekly: DAYS_IN_WEEK };
const MONTH_STEP: Readonly<Partial<Record<Schedule, number>>> = { monthly: 1, quarterly: MONTHS_IN_QUARTER };
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const ORDINAL_SUFFIX: Readonly<Record<string, string>> = { one: "st", two: "nd", few: "rd", other: "th" };
const ORDINALS = new Intl.PluralRules("en-US", { type: "ordinal" });

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value.length > 0;
  } catch {
    return false;
  }
}

/** Every time zone the server knows, with UTC first. */
export const timeZones = (): readonly string[] => [DEFAULT_TIME_ZONE, ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== DEFAULT_TIME_ZONE)];

export function parseStart(start: string): WallTime | null {
  const match = START_PATTERN.exec(start);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const valid = month >= 1 && month <= MONTHS_IN_YEAR && day >= 1 && day <= Math.min(MAX_DAY, daysInMonth(year, month)) && hour <= MAX_HOUR && minute <= MAX_MINUTE;
  return valid ? { year, month, day, hour, minute } : null;
}

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A wall-clock time as if it were UTC. Lets us do calendar math without time zones getting in the way. */
const wallMs = (wall: WallTime): number => Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);

/** How far the zone's clock is ahead of UTC at this moment. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((item) => item.type === type)?.value);
  const asUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
  return asUtc - Math.floor(instant / MINUTE_MS) * MINUTE_MS;
}

/** The real moment a wall-clock time happens in a zone. A time skipped by a clock change moves forward with it. */
function wallToInstant(wall: number, timeZone: string): number {
  const guess = wall - zoneOffsetMs(wall, timeZone);
  return wall - zoneOffsetMs(guess, timeZone);
}

const instantToWall = (instant: number, timeZone: string): number => instant + zoneOffsetMs(instant, timeZone);

/** The wall-clock time of run number k, counting from 0. Monthly runs keep the start's day, or the month's last day when it's shorter. */
function runWall(start: WallTime, schedule: Schedule, k: number): number {
  const months = MONTH_STEP[schedule];
  if (!months) return wallMs(start) + k * (DAY_STEP[schedule] ?? 0) * DAY_MS;
  const first = new Date(Date.UTC(start.year, start.month - 1 + k * months, 1));
  const day = Math.min(start.day, daysInMonth(first.getUTCFullYear(), first.getUTCMonth() + 1));
  return Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day, start.hour, start.minute);
}

/** A run number close to, and not past, the first run after `afterWall`. */
function estimateRun(start: WallTime, schedule: Schedule, afterWall: number): number {
  const months = MONTH_STEP[schedule];
  if (months) {
    const after = new Date(afterWall);
    const monthsPassed = (after.getUTCFullYear() - start.year) * MONTHS_IN_YEAR + (after.getUTCMonth() + 1 - start.month);
    return Math.max(0, Math.floor(monthsPassed / months) - 1);
  }
  const days = DAY_STEP[schedule] ?? 1;
  return Math.max(0, Math.floor((afterWall - wallMs(start)) / (days * DAY_MS)) - 1);
}

/** The first scheduled run strictly after `after`, or null when there are no more runs. */
export function nextRun(rule: ScheduleRule, after: Date): Date | null {
  const start = parseStart(rule.start);
  if (!start || rule.schedule === "off" || !isTimeZone(rule.timeZone)) return null;
  const firstRun = wallToInstant(wallMs(start), rule.timeZone);
  if (rule.schedule === "once") return firstRun > after.getTime() ? new Date(firstRun) : null;
  const k = estimateRun(start, rule.schedule, instantToWall(after.getTime(), rule.timeZone));
  const runs = Array.from({ length: LOOKAHEAD }, (_, i) => wallToInstant(runWall(start, rule.schedule, k + i), rule.timeZone));
  const next = runs.find((run) => run > after.getTime());
  return next === undefined ? null : new Date(next);
}

const pad = (value: number): string => String(value).padStart(PAD, "0");

/** A date and time as the zone's clock shows it, in the "2026-12-20T02:00" form the start uses. */
export function toStart(date: Date, timeZone: string): string {
  const wall = new Date(instantToWall(date.getTime(), timeZone));
  return `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}

/** Tomorrow at 2 AM in the zone: a quiet hour for most websites. */
export function defaultStart(timeZone: string, now: Date = new Date()): string {
  const tomorrow = toStart(new Date(now.getTime() + DAY_MS), timeZone);
  return `${tomorrow.slice(0, tomorrow.indexOf("T"))}T${pad(DEFAULT_HOUR)}:00`;
}

const clockTime = (wall: WallTime): string => {
  const hour = wall.hour % NOON || NOON;
  return `${hour}:${pad(wall.minute)} ${wall.hour < NOON ? "AM" : "PM"}`;
};

const ordinal = (day: number): string => `${day}${ORDINAL_SUFFIX[ORDINALS.select(day)] ?? "th"}`;

const monthDay = (wall: WallTime): string => `${ordinal(wall.day)}${wall.day > SHORT_MONTH_END ? " (or the last day of shorter months)" : ""}`;

const DESCRIBE: Readonly<Record<Exclude<Schedule, "off">, (wall: WallTime) => string>> = {
  once: (wall) => `Once, on ${new Date(wallMs(wall)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" })} at ${clockTime(wall)}`,
  daily: (wall) => `Every day at ${clockTime(wall)}`,
  weekly: (wall) => `Every ${WEEKDAYS[new Date(wallMs(wall)).getUTCDay()]} at ${clockTime(wall)}`,
  monthly: (wall) => `Every month on the ${monthDay(wall)} at ${clockTime(wall)}`,
  quarterly: (wall) => `Every 3 months on the ${monthDay(wall)} at ${clockTime(wall)}`,
};

/** A plain sentence for a rule, like "Every Monday at 2:00 AM". */
export function describeSchedule(rule: ScheduleRule): string {
  const start = parseStart(rule.start);
  return start && rule.schedule !== "off" ? DESCRIBE[rule.schedule](start) : "Off";
}

/** A moment as the zone's clock shows it, like "Mon, Dec 21, 2:00 AM EST". */
export const formatRun = (date: Date, timeZone: string): string =>
  date.toLocaleString("en-US", { timeZone: isTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

const DAY_LENGTH_MS = 86_400_000;

export type RuleCheck = { readonly ok: true; readonly next: Date } | { readonly ok: false; readonly error: string };

/** Checks a repeating or one-time rule a person picked, and finds its first run. */
export function checkRule(rule: ScheduleRule, now: Date = new Date()): RuleCheck {
  if (rule.schedule === "off") return { ok: false, error: "Pick how often to scan." };
  if (!isTimeZone(rule.timeZone)) return { ok: false, error: "Pick a time zone." };
  if (!parseStart(rule.start)) return { ok: false, error: "Pick a start date and time." };
  const next = nextRun(rule, now);
  if (!next) return { ok: false, error: "Pick a time in the future for a one-time scan." };
  if (next.getTime() - now.getTime() > MAX_START_DAYS * DAY_LENGTH_MS) return { ok: false, error: "Pick a start date within the next year." };
  return { ok: true, next };
}
