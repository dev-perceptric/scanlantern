import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, SeverityBadge, StatusBadge, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, listTargets, looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "Findings" };

function FilterLink({ query, name, value, label }: { readonly query: Record<string, string>; readonly name: string; readonly value: string; readonly label: string }): ReactNode {
  const active = (query[name] ?? "") === value;
  const next = new URLSearchParams({ ...query, [name]: value });
  if (!value) next.delete(name);
  return (
    <Link href={`/app/findings?${next.toString()}`} className={`rounded-full px-3 py-1 text-sm ${active ? "bg-night text-white" : "bg-white text-ink hover:bg-line"}`}>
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
      <div className="mb-6 space-y-3">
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
              <FilterLink key={item.id} query={query} name="target" value={item.id} label={item.host} />
            ))}
          </div>
        ) : null}
      </div>
      {findings.length ? (
        <ul className="divide-y divide-line rounded-lg bg-white">
          {findings.map((finding) => (
            <li key={finding.id}>
              <Link href={`/app/findings/${finding.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-paper sm:flex-row sm:items-center sm:gap-3">
                <SeverityBadge severity={finding.severity} />
                <span className="flex-1 font-semibold">
                  {finding.title}
                  {finding.reopened ? <span className="ml-2 text-xs font-normal text-sev-high">Came back</span> : null}
                </span>
                <span className="text-sm text-slate">{finding.host}</span>
                <StatusBadge status={finding.status} />
                <span className="w-28 text-sm text-slate sm:text-right">{timeAgo(finding.lastSeenAt)}</span>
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
