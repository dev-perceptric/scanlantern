import { SEVERITY_RANK, type Severity } from "./findings";

export const GRADES = ["A", "B", "C", "D", "F"] as const;
export type Grade = (typeof GRADES)[number];

/** Grade from the open findings: any Critical = F, High = D, Medium = C, Low = B, none = A. */
export function gradeFor(openSeverities: readonly Severity[]): Grade {
  const worst = openSeverities.reduce((max, severity) => Math.max(max, SEVERITY_RANK[severity]), 0);
  return GRADES[worst];
}

export const GRADE_TEXT: Readonly<Record<Grade, string>> = {
  A: "No open problems found.",
  B: "Only minor problems left.",
  C: "Some problems worth fixing soon.",
  D: "Serious problems need fixing.",
  F: "Critical problems need fixing now.",
};
