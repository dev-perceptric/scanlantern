import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CircleDashed, Globe, RotateCcw, SearchX, SlidersHorizontal } from "lucide-react";
import { PAGE_ICON, SEVERITY_ICON, STATUS_ICON, type LucideIcon } from "@/components/icons";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, SeverityBadge, StatusBadge, panelClass, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, listTargets, looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "Findings" };

const FILTER =
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-fg-3 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:text-fg-1 hover:duration-0 [&_svg]:size-3.5";
const FILTER_ON = "bg-fg-1 !text-ground shadow-none hover:!bg-fg-1";

function FilterRow({ icon: Icon, label, children }: { readonly icon: LucideIcon; readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 inline-flex w-24 items-center gap-2 text-sm font-semibold text-fg-4">
        <Icon size={16} aria-hidden="true" />
        {label}
      </span>
      {children}
    </div>
  );
}

function FilterLink({ query, name, value, label, icon: Icon, plain = false }: { readonly query: Record<string, string>; readonly name: string; readonly value: string; readonly label: string; readonly icon?: LucideIcon; readonly plain?: boolean }): ReactNode {
  const active = (query[name] ?? "") === value;
  const next = new URLSearchParams({ ...query, [name]: value });
  if (!value) next.delete(name);
  return (
    <Link href={`/app/findings?${next.toString()}`} aria-current={active ? "true" : undefined} className={`${FILTER} ${active ? FILTER_ON : ""} ${plain ? "font-mono text-[12.5px] [font-variation-settings:normal]" : ""}`}>
      {Icon ? <Icon aria-hidden="true" strokeWidth={2.2} /> : null}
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
      <PageTitle title="Findings" icon={PAGE_ICON.findings}>Every problem we found, worst first.</PageTitle>
      <div className={`mb-8 space-y-3 p-4 ${panelClass}`}>
        <FilterRow icon={CircleDashed} label="Status">
          {STATUSES.map((value) => (
            <FilterLink key={value} query={query} name="status" value={value} label={STATUS_LABEL[value]} icon={STATUS_ICON[value]} />
          ))}
          <FilterLink query={query} name="status" value="all" label="All" />
        </FilterRow>
        <FilterRow icon={SlidersHorizontal} label="Severity">
          <FilterLink query={query} name="severity" value="" label="Any" />
          {SEVERITIES.map((value) => (
            <FilterLink key={value} query={query} name="severity" value={value} label={SEVERITY_LABEL[value]} icon={SEVERITY_ICON[value]} />
          ))}
        </FilterRow>
        {targets.length > 1 ? (
          <FilterRow icon={Globe} label="Target">
            <FilterLink query={query} name="target" value="" label="All" />
            {targets.map((item) => (
              <FilterLink key={item.id} query={query} name="target" value={item.id} label={item.host} plain />
            ))}
          </FilterRow>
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
                  {finding.reopened ? <span className="sl-chip sl-chip--high ml-3 align-middle"><RotateCcw aria-hidden="true" />Came back</span> : null}
                </span>
                <span className="font-mono text-sm text-fg-4">{finding.host}</span>
                <StatusBadge status={finding.status} />
                <span className="w-28 text-sm text-fg-4 sm:text-right">{timeAgo(finding.lastSeenAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Nothing here" icon={SearchX}>
          <p>No findings match these filters.</p>
        </Empty>
      )}
    </>
  );
}
