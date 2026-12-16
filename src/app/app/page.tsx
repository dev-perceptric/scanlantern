import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HealthGauge, RiskTiles, StatBar } from "@/components/app/Dashboard";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, Empty, SectionTitle, SeverityBadge, panelClass, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import type { Severity } from "@/lib/findings";
import { RANGES, RANGE_DAYS, RANGE_LABEL, RANGE_SINCE, SEVERITY_WEIGHT, healthScore, isRange, type Range } from "@/lib/health";
import { dashboardData, listScans, listTargets, recentSubdomains, type DashboardData, type ScanRow } from "@/lib/queries";

export const metadata: Metadata = { title: "Overview" };

const RECENT_SCANS = 5;
const DAY_MS = 86_400_000;

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

const RANGE_LINK = "sl-label rounded-sm px-3 py-1.5 transition-colors duration-[var(--dur-out)] hover:text-fg-1 hover:duration-0";

function RangePicker({ current }: { readonly current: Range }): ReactNode {
  return (
    <nav aria-label="Time range" className="inline-flex gap-1 rounded-md bg-bg-7 p-1 contour">
      {RANGES.map((range) => (
        <Link key={range} href={`/app?range=${range}`} aria-current={range === current ? "true" : undefined} className={`${RANGE_LINK} ${range === current ? "bg-bg-5 text-fg-1" : ""}`}>
          {RANGE_LABEL[range]}
        </Link>
      ))}
    </nav>
  );
}

function ScanCounters({ data }: { readonly data: DashboardData }): ReactNode {
  return (
    <div className="flex items-center gap-4 rounded-md bg-bg-7 px-4 py-2.5 text-sm contour">
      <Link href="/app/scans" className={`hover:text-fg-1 ${data.running ? "text-lamp-ink" : "text-fg-4"}`}>
        <span className={`mr-2 inline-block size-2 rounded-full ${data.running ? "bg-lamp" : "bg-bg-4"}`} aria-hidden="true" />
        {data.running} running
      </Link>
      <span className="h-4 w-px bg-bg-5" aria-hidden="true" />
      <Link href="/app/schedules" className="text-fg-2 hover:text-fg-1">
        {data.scheduled} scheduled
      </Link>
    </div>
  );
}

function ScoreChange({ now, then, range }: { readonly now: number; readonly then: number; readonly range: Range }): ReactNode {
  const change = now - then;
  if (!change) return <p className="text-fg-3">Same as {RANGE_SINCE[range]}.</p>;
  return (
    <p className={change > 0 ? "text-ok" : "text-high"}>
      {change > 0 ? "Up" : "Down"} {Math.abs(change)} from {RANGE_SINCE[range]}.
    </p>
  );
}

function HealthCard({ score, data, range }: { readonly score: number; readonly data: DashboardData; readonly range: Range }): ReactNode {
  return (
    <section className={`grid gap-8 p-6 sm:grid-cols-2 sm:p-8 ${panelClass}`}>
      <div className="self-center">
        <HealthGauge score={score} />
      </div>
      <div className="space-y-5 text-sm">
        <div>
          <h2 className="sl-label mb-2">About your score</h2>
          <ScoreChange now={score} then={healthScore(data.openThen)} range={range} />
          <p className="mt-1 text-fg-4">It starts at 100. Each open problem takes points off: critical 25, high 10, medium 4, low 1.</p>
        </div>
        <div>
          <h2 className="sl-label mb-2">{data.topIssues.length ? "Costing you the most points" : "Nothing is costing you points"}</h2>
          {data.topIssues.length ? (
            <ul className="space-y-2">
              {data.topIssues.map((issue) => (
                <li key={issue.id}>
                  <Link href={`/app/findings/${issue.id}`} className="group flex items-start gap-3">
                    <span className="mt-0.5 w-8 shrink-0 text-right font-mono text-xs text-fg-4">-{SEVERITY_WEIGHT[issue.severity]}</span>
                    <span className="min-w-0 text-fg-2 group-hover:text-fg-1 group-hover:underline group-hover:underline-offset-3">
                      {issue.title}
                      <span className="block truncate font-mono text-xs text-fg-4">{issue.host}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-3">Keep scanning on a schedule to stay this way.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function RecentScans({ scans }: { readonly scans: readonly ScanRow[] }): ReactNode {
  if (!scans.length) return <p className={`px-4 py-6 text-sm text-fg-3 ${panelClass}`}>No scans yet.</p>;
  return (
    <ul className={rowsClass}>
      {scans.map((scan) => (
        <li key={scan.id} className="flex items-center gap-3 px-4 py-3">
          <Link href={`/app/scans/${scan.id}`} className="min-w-0 flex-1 hover:underline hover:underline-offset-3">
            <span className="block truncate font-mono text-sm text-fg-1">{scan.host}</span>
            <span className="block text-xs text-fg-4">
              {TRIGGER_LABEL[scan.trigger] ?? "Scan"}, {timeAgo(scan.createdAt)}
            </span>
          </Link>
          <ScanStatus status={scan.status} />
          {scan.status === "done" ? (
            <Link href={`/app/report?target=${scan.targetId}`} className="sl-link text-xs">
              Report
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RecentRisks({ data, range }: { readonly data: DashboardData; readonly range: Range }): ReactNode {
  if (!data.recentRisks.length) return <p className={`px-4 py-6 text-sm text-fg-3 ${panelClass}`}>No new problems in the last {RANGE_LABEL[range].toLowerCase()}.</p>;
  return (
    <ul className={rowsClass}>
      {data.recentRisks.map((risk) => (
        <li key={risk.id}>
          <Link href={`/app/findings/${risk.id}`} className={`flex items-start gap-3 px-4 py-3 ${rowLinkClass}`}>
            <SeverityBadge severity={risk.severity} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-fg-1">{risk.title}</span>
              <span className="block truncate font-mono text-xs text-fg-4">{risk.host}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Overview({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const query = await searchParams;
  const picked = param(query.range) ?? "";
  const range: Range = isRange(picked) ? picked : "30d";
  const since = new Date(Date.now() - RANGE_DAYS[range] * DAY_MS);
  const [targets, scans, subdomains, data] = await Promise.all([
    listTargets(workspace.id),
    listScans(workspace.id, undefined, RECENT_SCANS),
    recentSubdomains(workspace.id),
    dashboardData(workspace.id, since),
  ]);
  if (!targets.length) {
    return (
      <>
        <PageTitle title="Welcome to ScanLantern" />
        <Empty title="Add your first target to start">
          <p>A target is a domain or server you own, like yourcompany.com.</p>
          <div className="mt-6">
            <ButtonLink href="/app/targets/new">Add a target</ButtonLink>
          </div>
        </Empty>
      </>
    );
  }
  const open: readonly Severity[] = targets.flatMap((target) => target.openSeverities);
  const counts = open.reduce<Partial<Record<Severity, number>>>((acc, severity) => ({ ...acc, [severity]: (acc[severity] ?? 0) + 1 }), {});
  const riskTotal = open.filter((severity) => severity !== "info").length;
  return (
    <>
      <PageTitle
        title="Overview"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <ScanCounters data={data} />
            <ButtonLink href="/app/targets/new" kind="shade">
              Add a target
            </ButtonLink>
            <ButtonLink href="/app/scans/new">New scan</ButtonLink>
          </div>
        }
      >
        <RangePicker current={range} />
      </PageTitle>

      <div className="grid gap-8 xl:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Health score</SectionTitle>
          </div>
          <HealthCard score={healthScore(open)} data={data} range={range} />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Open risks</SectionTitle>
            <p className="mb-3 text-sm text-fg-4">{riskTotal} in all</p>
          </div>
          <RiskTiles counts={counts} />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <StatBar href="/app/findings?status=accepted" label="Accepted" value={data.accepted} />
            <StatBar href="/app/findings?status=fixed" label={`Fixed, last ${RANGE_LABEL[range].toLowerCase()}`} value={data.closedInRange} good />
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-3">
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Recent scans</SectionTitle>
            <Link href="/app/targets" className="sl-link mb-3 text-sm">
              All targets
            </Link>
          </div>
          <RecentScans scans={scans} />
        </section>
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle>New risks</SectionTitle>
            <Link href="/app/findings" className="sl-link mb-3 text-sm">
              All risks
            </Link>
          </div>
          <RecentRisks data={data} range={range} />
        </section>
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Subdomains found</SectionTitle>
            <p className="mb-3 text-sm text-fg-4">{subdomains.live} live</p>
          </div>
          {subdomains.rows.length ? (
            <ul className={rowsClass}>
              {subdomains.rows.map((item) => (
                <li key={item.id}>
                  <Link href={`/app/targets/${item.targetId}#subdomains`} className={`flex items-center gap-3 px-4 py-3 ${rowLinkClass}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-sm text-fg-1">{item.host}</span>
                      <span className="block truncate text-xs text-fg-4">
                        Under {item.rootHost}
                        {item.watchedTargetId ? ", watched" : ""}
                      </span>
                    </span>
                    {item.isNew ? <span className="sl-chip sl-chip--lamp">New</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`px-4 py-6 text-sm text-fg-3 ${panelClass}`}>None yet. Each scan of a main domain looks for them.</p>
          )}
        </section>
      </div>
    </>
  );
}
