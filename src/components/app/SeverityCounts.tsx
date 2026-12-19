import type { ReactNode } from "react";
import { SEVERITY_ICON } from "@/components/icons";
import { SEVERITIES, SEVERITY_LABEL, type Severity } from "@/lib/findings";
import { StatStrip, type StatItem, type StatTone } from "./Kit";

/** Info has no color of its own in the strip. */
const SEVERITY_TONE: Readonly<Record<Severity, StatTone | undefined>> = {
  critical: "critical",
  high: "high",
  medium: "medium",
  low: "low",
  info: undefined,
};

/** Open findings per severity in one strip: the number in the severity color, each links to the filtered list. */
export function SeverityCounts({ severities }: { readonly severities: readonly Severity[] }): ReactNode {
  const counts = severities.reduce<Partial<Record<Severity, number>>>((acc, severity) => ({ ...acc, [severity]: (acc[severity] ?? 0) + 1 }), {});
  const items: readonly StatItem[] = SEVERITIES.map((severity) => ({
    label: SEVERITY_LABEL[severity],
    value: counts[severity] ?? 0,
    icon: SEVERITY_ICON[severity],
    tone: SEVERITY_TONE[severity],
    href: `/app/findings?status=open&severity=${severity}`,
  }));
  return <StatStrip items={items} />;
}
