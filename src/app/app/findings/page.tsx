import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, SeverityBadge, StatusBadge, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, listTargets, looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "Findings" };

const FILTER = "sl-label rounded-sm px-3 py-2 shadow-[inset_0_0_0_1px_var(--bg-5)] transition-colors duration-[var(--dur-out)] hover:text-fg-1 hover:duration-0";

function FilterLink({ query, name, value, label, plain = false }: { readonly query: Record<string, string>; readonly name: string; readonly value: string; readonly label: string; readonly plain?: boolean }): ReactNode {
  const active = (query[name] ?? "") === value;
  const next = new URLSearchParams({ ...query, [name]: value });
  if (!value) next.delete(name);
  return (
    <Link href={`/app/findings?${next.toString()}`} aria-current={active ? "true" : undefined} className={`${FILTER} ${active ? "bg-bg-5 text-fg-1" : ""} ${plain ? "normal-case" : ""}`}>
      {label}
    </Link>
  );
}

export default async function FindingsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const status = param(raw.status) ?? "open";
  const severity = param(raw.severity) ?? "";
  const target = param(raw.target) ?? "";
  const query = { status, ...(severity ? { severity } : {}), ...(target ? { target } : {}) };
  const [findings, targets] = await Promise.all([
    listFindings(workspace.id, {
      status: isStatus(status) ? status : undefined,
      severity: isSeverity(severity) ? severity : undefined,
      targetId: looksLikeId(target) ? target : undefined,
    }),
    listTargets(workspace.id),
  ]);
  return (
    <>
      <PageTitle title="Findings">Every problem we found, worst first.</PageTitle>
      <div className="mb-8 space-y-3">
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((value) => (
            <FilterLink key={value} query={query} name="status" value={value} label={STATUS_LABEL[value]} />
          ))}
          <FilterLink query={query} name="status" value="all" label="All" />
        </div>
        <div className="flex flex-wrap gap-2">
          <FilterLink query={query} name="severity" value="" label="Any severity" />
          {SEVERITIES.map((value) => (
            <FilterLink key={value} query={query} name="severity" value={value} label={SEVERITY_LABEL[value]} />
          ))}
        </div>
        {targets.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            <FilterLink query={query} name="target" value="" label="All targets" />
            {targets.map((item) => (
              <FilterLink key={item.id} query={query} name="target" value={item.id} label={item.host} plain />
            ))}
          </div>
        ) : null}
      </div>
      {findings.length ? (
        <ul className={rowsClass}>
          {findings.map((finding) => (
            <li key={finding.id}>
              <Link href={`/app/findings/${finding.id}`} className={`flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 ${rowLinkClass}`}>
                <SeverityBadge severity={finding.severity} />
                <span className="flex-1 font-semibold text-fg-1">
                  {finding.title}
                  {finding.reopened ? <span className="sl-chip sl-chip--high ml-3 align-middle">Came back</span> : null}
                </span>
                <span className="font-mono text-sm text-fg-4">{finding.host}</span>
                <StatusBadge status={finding.status} />
                <span className="w-28 text-sm text-fg-4 sm:text-right">{timeAgo(finding.lastSeenAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Nothing here">
          <p>No findings match these filters.</p>
        </Empty>
      )}
    </>
  );
}
