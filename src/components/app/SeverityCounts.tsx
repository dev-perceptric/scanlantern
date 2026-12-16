import Link from "next/link";
import type { ReactNode } from "react";
import { SEVERITY_ICON } from "@/components/icons";
import { SEVERITIES, SEVERITY_LABEL, type Severity } from "@/lib/findings";

const SEVERITY_TEXT: Readonly<Record<Severity, string>> = {
  critical: "text-critical",
  high: "text-high",
  medium: "text-medium",
  low: "text-low",
  info: "text-info",
};

/** Open findings per severity: the number in the severity color, links to the filtered list. */
export function SeverityCounts({ severities }: { readonly severities: readonly Severity[] }): ReactNode {
  const counts = severities.reduce<Record<string, number>>((acc, severity) => ({ ...acc, [severity]: (acc[severity] ?? 0) + 1 }), {});
  return (
    <dl className="sl-counts grid-cols-2 sm:grid-cols-5">
      {SEVERITIES.map((severity) => {
        const count = counts[severity] ?? 0;
        const Icon = SEVERITY_ICON[severity];
        return (
          <Link key={severity} href={`/app/findings?status=open&severity=${severity}`} className={`sl-count sl-count--${severity} flex-col-reverse justify-end last:col-span-2 sm:last:col-span-1 transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0`}>
            <dt className="sl-label flex items-center gap-1.5">
              <Icon size={15} aria-hidden="true" className={count ? SEVERITY_TEXT[severity] : "text-fg-6"} />
              {SEVERITY_LABEL[severity]}
            </dt>
            <dd className="sl-count__n" data-zero={count === 0 ? "" : undefined}>
              {count}
            </dd>
          </Link>
        );
      })}
    </dl>
  );
}
