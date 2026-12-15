import Link from "next/link";
import type { ReactNode } from "react";
import { SEVERITIES, SEVERITY_LABEL, type Severity } from "@/lib/findings";

const BAR: Readonly<Record<Severity, string>> = {
  critical: "border-sev-critical",
  high: "border-sev-high",
  medium: "border-sev-medium",
  low: "border-sev-low",
  info: "border-sev-info",
};

export function SeverityCounts({ severities }: { readonly severities: readonly Severity[] }): ReactNode {
  const counts = severities.reduce<Record<string, number>>((acc, severity) => ({ ...acc, [severity]: (acc[severity] ?? 0) + 1 }), {});
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
      {SEVERITIES.map((severity) => (
        <Link key={severity} href={`/app/findings?status=open&severity=${severity}`} className={`block border-l-4 bg-white px-4 py-3 hover:bg-paper ${BAR[severity]}`}>
          <dt className="text-sm text-slate">{SEVERITY_LABEL[severity]}</dt>
          <dd className="text-2xl font-bold">{counts[severity] ?? 0}</dd>
        </Link>
      ))}
    </dl>
  );
}
