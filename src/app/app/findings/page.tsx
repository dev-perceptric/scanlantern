import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowDownWideNarrow, CircleDashed, Download, Globe, RotateCcw, SearchX, SlidersHorizontal, Tag } from "lucide-react";
import { PAGE_ICON, SEVERITY_ICON, STATUS_ICON, type LucideIcon } from "@/components/icons";
import { BulkForm } from "@/components/app/BulkForm";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { CvssCell, EpssCell, TagChips } from "@/components/app/RiskBits";
import { ButtonLink, Empty, SeverityBadge, StatusBadge, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, listTags, listTargets, looksLikeId, type FindingSort } from "@/lib/queries";
import { bulkFindings } from "../risk-actions";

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

const SORTS: readonly { readonly value: FindingSort; readonly label: string }[] = [
  { value: "severity", label: "Severity" },
  { value: "epss", label: "Exploit odds (EPSS)" },
  { value: "cvss", label: "CVSS" },
];
const isSort = (value: string): value is FindingSort => SORTS.some((sort) => sort.value === value);

const OK_TEXT: Readonly<Record<string, string>> = { accepted: "Accepted the risk on", tagged: "Tagged" };

export default async function FindingsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const status = param(raw.status) ?? "open";
  const severity = param(raw.severity) ?? "";
  const target = param(raw.target) ?? "";
  const tag = param(raw.tag) ?? "";
  const sort = param(raw.sort) ?? "";
  const query = { status, ...(severity ? { severity } : {}), ...(target ? { target } : {}), ...(tag ? { tag } : {}), ...(sort ? { sort } : {}) };
  const [findings, targets, tags] = await Promise.all([
    listFindings(workspace.id, {
      status: isStatus(status) ? status : undefined,
      severity: isSeverity(severity) ? severity : undefined,
      targetId: looksLikeId(target) ? target : undefined,
      tag: tag || undefined,
      sort: isSort(sort) ? sort : "severity",
    }),
    listTargets(workspace.id),
    listTags(workspace.id),
  ]);
  const okWord = OK_TEXT[param(raw.ok) ?? ""];
  const count = Number(param(raw.count) ?? "0");
  const ok = okWord ? `${okWord} ${count} finding${count === 1 ? "" : "s"}.` : undefined;
  const queryString = new URLSearchParams(query).toString();
  const showScores = findings.some((finding) => finding.cvssScore !== null || finding.epss !== null || finding.kev);
  return (
    <>
      <PageTitle
        title="Findings"
        icon={PAGE_ICON.findings}
        action={<ButtonLink href={`/app/findings/export?${queryString}`} kind="shade" icon={Download}>Export CSV</ButtonLink>}
      >
        Every problem we found, worst first. Pick rows to accept the risk or tag them.
      </PageTitle>
      <Flash error={param(raw.error)} ok={ok} />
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
        {tags.length ? (
          <FilterRow icon={Tag} label="Tag">
            <FilterLink query={query} name="tag" value="" label="Any" />
            {tags.map((value) => (
              <FilterLink key={value} query={query} name="tag" value={value} label={value} />
            ))}
          </FilterRow>
        ) : null}
        <FilterRow icon={ArrowDownWideNarrow} label="Sort by">
          {SORTS.map((item) => (
            <FilterLink key={item.value} query={query} name="sort" value={item.value === "severity" ? "" : item.value} label={item.label} />
          ))}
        </FilterRow>
      </div>
      {findings.length ? (
        <BulkForm action={bulkFindings} back={queryString}>
          <div className={rowsClass}>
            <div className="hidden items-center gap-4 px-4 py-2 text-xs font-semibold text-fg-4 lg:flex" aria-hidden="true">
              <span className="w-4" />
              <span className="w-24">Severity</span>
              <span className="flex-1">Finding</span>
              {showScores ? <span className="w-12 text-right">CVSS</span> : null}
              {showScores ? <span className="w-16 text-right">EPSS</span> : null}
              <span className="w-28">Status</span>
              <span className="w-24 text-right">Last seen</span>
            </div>
            {findings.map((finding) => (
              <div key={finding.id} className="relative flex flex-col gap-2 px-4 py-3.5 transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0 lg:flex-row lg:items-center lg:gap-4">
                <input type="checkbox" name="id" value={finding.id} aria-label={`Pick ${finding.title}`} className="relative z-10 size-4" />
                <span className="w-24"><SeverityBadge severity={finding.severity} /></span>
                <span className="min-w-0 flex-1">
                  <Link href={`/app/findings/${finding.id}`} className="font-semibold text-fg-1 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--lamp)]">
                    {finding.title}
                  </Link>
                  {finding.reopened ? <span className="sl-chip sl-chip--high ml-3 align-middle"><RotateCcw aria-hidden="true" />Came back</span> : null}
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm text-fg-4">{finding.host}</span>
                    <TagChips tags={finding.tags} />
                  </span>
                </span>
                {showScores ? <span className="text-sm lg:w-12 lg:text-right"><span className="text-fg-4 lg:hidden">CVSS </span><CvssCell score={finding.cvssScore} /></span> : null}
                {showScores ? <span className="text-sm lg:w-16 lg:text-right"><span className="text-fg-4 lg:hidden">EPSS </span><EpssCell epss={finding.epss} kev={finding.kev} /></span> : null}
                <span className="lg:w-28"><StatusBadge status={finding.status} /></span>
                <span className="text-sm text-fg-4 lg:w-24 lg:text-right">{timeAgo(finding.lastSeenAt)}</span>
              </div>
            ))}
          </div>
        </BulkForm>
      ) : (
        <Empty title="Nothing here" icon={SearchX}>
          <p>No findings match these filters.</p>
        </Empty>
      )}
    </>
  );
}
