import type { Severity } from "./findings";

export const MAX_SCORE = 100;
const CRITICAL_POINTS = 25;
const HIGH_POINTS = 10;
const MEDIUM_POINTS = 4;
const GOOD_MIN = 90;
const FAIR_MIN = 70;
const POOR_MIN = 40;
const MONTH_DAYS = 30;
const QUARTER_DAYS = 90;
const YEAR_DAYS = 365;

/** Points each open problem takes off the score. Info notes cost nothing. */
export const SEVERITY_WEIGHT: Readonly<Record<Severity, number>> = { critical: CRITICAL_POINTS, high: HIGH_POINTS, medium: MEDIUM_POINTS, low: 1, info: 0 };

/** Starts at 100 and drops for each open problem, never below 0. */
export const healthScore = (open: readonly Severity[]): number =>
  Math.max(0, MAX_SCORE - open.reduce((sum, severity) => sum + SEVERITY_WEIGHT[severity], 0));

export type HealthTone = "ok" | "medium" | "high" | "critical";

export interface HealthBand {
  readonly min: number;
  readonly label: string;
  readonly tone: HealthTone;
}

/** Highest band first: a score falls in the first band whose minimum it reaches. */
const BANDS: readonly HealthBand[] = [
  { min: GOOD_MIN, label: "Good health", tone: "ok" },
  { min: FAIR_MIN, label: "Fair health", tone: "medium" },
  { min: POOR_MIN, label: "Poor health", tone: "high" },
  { min: 0, label: "At risk", tone: "critical" },
];

export const healthBand = (score: number): HealthBand => BANDS.find((band) => score >= band.min) ?? BANDS[BANDS.length - 1];

export const RANGES = ["30d", "90d", "1y"] as const;
export type Range = (typeof RANGES)[number];

export const RANGE_DAYS: Readonly<Record<Range, number>> = { "30d": MONTH_DAYS, "90d": QUARTER_DAYS, "1y": YEAR_DAYS };
export const RANGE_LABEL: Readonly<Record<Range, string>> = { "30d": "30 days", "90d": "90 days", "1y": "Year" };
export const RANGE_SINCE: Readonly<Record<Range, string>> = { "30d": "last month", "90d": "3 months ago", "1y": "a year ago" };

export const isRange = (value: string): value is Range => (RANGES as readonly string[]).includes(value);
