import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowDownWideNarrow, CircleDashed, Clock, Download, Gauge, Globe, ListChecks, Percent, RotateCcw, SearchX, ShieldAlert, SlidersHorizontal, SquareCheck, Tag } from "lucide-react";
import { Cell, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON, SEVERITY_ICON, STATUS_ICON, type LucideIcon } from "@/components/icons";
import { BulkForm } from "@/components/app/BulkForm";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { CvssCell, EpssCell, TagChips } from "@/components/app/RiskBits";
import { ButtonLink, Empty, SeverityBadge, StatusBadge, panelClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, isSeverity, isStatus } from "@/lib/findings";
import { listFindings, listTags, listTargets, looksLikeId, type FindingSort } from "@/lib/queries";
import { bulkFindings } from "../risk-actions";

export const metadata: Metadata = { title: "Findings" };

const FILTER =
  "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-fg-3 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:text-fg-1 hover:duration-0 [&_svg]:size-3.5";
const FILTER_ON = "bg-fg-1 !text-ground shadow-none hover:!bg-fg-1";

function FilterRow({ icon: Icon, label, children }: { readonly icon: LucideIcon; readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2">
      <span className="mr-2 inline-flex w-24 items-center gap-2 text-[13px] text-fg-4">
        <Icon size={15} aria-hidden="true" />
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

const LEAD_COLUMNS: readonly Column[] = [
  { label: "Pick", icon: SquareCheck, align: "center", width: "56px" },
  { label: "Severity", icon: ShieldAlert, width: "120px" },
  { label: "Finding", icon: ListChecks },
];
const SCORE_COLUMNS_ONLY: readonly Column[] = [
  { label: "CVSS", icon: Gauge, align: "right", width: "80px" },
  { label: "EPSS", icon: Percent, align: "right", width: "90px" },
];
const TAIL_COLUMNS: readonly Column[] = [
  { label: "Status", icon: CircleDashed, width: "130px" },
  { label: "Last seen", icon: Clock, width: "120px" },
];
const COLUMNS: readonly Column[] = [...LEAD_COLUMNS, ...TAIL_COLUMNS];
const SCORE_COLUMNS: readonly Column[] = [...LEAD_COLUMNS, ...SCORE_COLUMNS_ONLY, ...TAIL_COLUMNS];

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
      <div className={`mb-6 divide-y divide-[var(--line)] ${panelClass}`}>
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
          <Sheet columns={showScores ? SCORE_COLUMNS : COLUMNS} label="Findings" minWidth="760px">
            {findings.map((finding) => (
              <tr key={finding.id}>
                <Cell align="center">
                  <input type="checkbox" name="id" value={finding.id} aria-label={`Pick ${finding.title}`} className="size-4 align-middle" />
                </Cell>
                <Cell>
                  <SeverityBadge severity={finding.severity} />
                </Cell>
                <TitleCell
                  href={`/app/findings/${finding.id}`}
                  sub={
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {finding.host}
                      <TagChips tags={finding.tags} />
                    </span>
                  }
                >
                  {finding.title}
                  {finding.reopened ? <span className="sl-chip sl-chip--high ml-2 align-middle"><RotateCcw aria-hidden="true" />Came back</span> : null}
                </TitleCell>
                {showScores ? <Cell num><CvssCell score={finding.cvssScore} /></Cell> : null}
                {showScores ? <Cell num><EpssCell epss={finding.epss} kev={finding.kev} /></Cell> : null}
                <Cell>
                  <StatusBadge status={finding.status} />
                </Cell>
                <Cell muted>{timeAgo(finding.lastSeenAt)}</Cell>
              </tr>
            ))}
          </Sheet>
        </BulkForm>
      ) : (
        <Empty title="Nothing here" icon={SearchX}>
          <p>No findings match these filters.</p>
        </Empty>
      )}
    </>
  );
}
