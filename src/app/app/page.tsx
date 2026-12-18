import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HealthGauge, RiskTiles, StatBar } from "@/components/app/Dashboard";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { CalendarClock, CircleCheck, Gauge, Globe, ListChecks, Play, Plus, Radar, ShieldAlert, ShieldCheck, Telescope, TrendingDown, TrendingUp } from "lucide-react";
import { PAGE_ICON, TRIGGER_ICON } from "@/components/icons";
import { ButtonLink, Empty, IconTile, SectionTitle, SeverityBadge, panelClass, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { GettingStarted, type StartStep } from "@/components/app/GettingStarted";
import { countChannels } from "@/lib/alerts";
import { requireWorkspace } from "@/lib/auth";
import { REPEATING } from "@/lib/plans";
import type { Severity } from "@/lib/findings";
import { RANGES, RANGE_DAYS, RANGE_LABEL, RANGE_SINCE, SEVERITY_WEIGHT, healthScore, isRange, type Range } from "@/lib/health";
import { dashboardData, listScans, listTargets, recentSubdomains, type DashboardData, type ScanRow } from "@/lib/queries";

export const metadata: Metadata = { title: "Overview" };

const RECENT_SCANS = 5;
const DAY_MS = 86_400_000;

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

function RangePicker({ current }: { readonly current: Range }): ReactNode {
  return (
    <nav aria-label="Time range" className="sl-seg mt-1">
      {RANGES.map((range) => (
        <Link key={range} href={`/app?range=${range}`} aria-current={range === current ? "true" : undefined}>
          {RANGE_LABEL[range]}
        </Link>
      ))}
    </nav>
  );
}

function ScanCounters({ data }: { readonly data: DashboardData }): ReactNode {
  return (
    <div className="flex h-11 items-center gap-4 rounded-md bg-bg-7 px-4 text-sm contour">
      <Link href="/app/scans" className={`inline-flex items-center gap-2 hover:text-fg-1 ${data.running ? "text-lamp-ink" : "text-fg-3"}`}>
        <Radar size={16} strokeWidth={2} aria-hidden="true" className={data.running ? "sl-spin" : "text-fg-4"} />
        {data.running} running
      </Link>
      <span className="h-4 w-px bg-line-strong" aria-hidden="true" />
      <Link href="/app/schedules" className="inline-flex items-center gap-2 text-fg-3 hover:text-fg-1">
        <CalendarClock size={16} strokeWidth={2} aria-hidden="true" className="text-fg-4" />
        {data.scheduled} scheduled
      </Link>
    </div>
  );
}

function ScoreChange({ now, then, range }: { readonly now: number; readonly then: number; readonly range: Range }): ReactNode {
  const change = now - then;
  if (!change) return <p className="text-fg-3">Same as {RANGE_SINCE[range]}.</p>;
  const Icon = change > 0 ? TrendingUp : TrendingDown;
  return (
    <p className={`flex items-center gap-2 font-semibold ${change > 0 ? "text-ok" : "text-high"}`}>
      <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
      {change > 0 ? "Up" : "Down"} {Math.abs(change)} from {RANGE_SINCE[range]}
    </p>
  );
}

function HealthCard({ score, data, range }: { readonly score: number; readonly data: DashboardData; readonly range: Range }): ReactNode {
  return (
    <section className={`grid gap-8 overflow-hidden p-6 sm:grid-cols-2 sm:p-8 ${panelClass}`}>
      <div className="sl-glow relative -m-6 grid place-items-center self-stretch p-6 [--glow-x:50%] [--glow-y:55%] sm:-m-8 sm:mr-0 sm:p-8">
        <div className="sl-rings pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
        <HealthGauge score={score} />
      </div>
      <div className="space-y-5 text-sm">
        <div>
          <h2 className="mb-2 text-sm font-bold text-fg-1">About your score</h2>
          <ScoreChange now={score} then={healthScore(data.openThen)} range={range} />
          <p className="mt-1 text-fg-4">It starts at 100. Each open finding takes points off: critical 25, high 10, medium 4, low 1.</p>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-bold text-fg-1">{data.topIssues.length ? "Costing you the most points" : "Nothing is costing you points"}</h2>
          {data.topIssues.length ? (
            <ul className="space-y-2">
              {data.topIssues.map((issue) => (
                <li key={issue.id}>
                  <Link href={`/app/findings/${issue.id}`} className="group flex items-start gap-3">
                    <span className="mt-0.5 w-9 shrink-0 rounded-sm bg-bg-6 py-0.5 text-center font-mono text-xs text-fg-2">-{SEVERITY_WEIGHT[issue.severity]}</span>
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
      {scans.map((scan) => {
        const Trigger = TRIGGER_ICON[scan.trigger] ?? Radar;
        return (
        <li key={scan.id} className="flex items-center gap-3 px-4 py-3">
          <IconTile icon={Trigger} size="s" />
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
        );
      })}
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
  const [targets, scans, subdomains, data, channels] = await Promise.all([
    listTargets(workspace.id),
    listScans(workspace.id, undefined, RECENT_SCANS),
    recentSubdomains(workspace.id),
    dashboardData(workspace.id, since),
    countChannels(workspace.id),
  ]);
  if (!targets.length) {
    return (
      <>
        <PageTitle title="Welcome to ScanLantern" icon={PAGE_ICON.overview} />
        <Empty title="Add your first target to start" icon={Globe}>
          <p>A target is a domain or server you own, like yourcompany.com.</p>
          <div className="mt-6">
            <ButtonLink href="/app/targets/new" icon={Plus}>Add a target</ButtonLink>
          </div>
        </Empty>
      </>
    );
  }
  const unverified = targets.find((target) => !target.verifiedAt);
  const steps: readonly StartStep[] = [
    { done: true, title: "Add a target", detail: "A domain or server you own.", href: "/app/targets", action: "Add one" },
    { done: !unverified, title: "Prove you own it", detail: "A DNS record or a file. Scans start after this.", href: unverified ? `/app/targets/${unverified.id}` : "/app/targets", action: "Show me how" },
    { done: scans.some((scan) => scan.status === "done"), title: "Run your first scan", detail: "Takes 5 to 20 minutes.", href: "/app/scans/new", action: "Start a scan" },
    { done: targets.some((target) => REPEATING.includes(target.schedule)), title: "Scan on a schedule", detail: "New problems get caught without you asking.", href: "/app/schedules", action: "Pick a schedule" },
    { done: channels > 0, title: "Get alerts", detail: "Email, Slack or Teams when something new shows up.", href: "/app/alerts", action: "Add an alert" },
  ];
  const open: readonly Severity[] = targets.flatMap((target) => target.openSeverities);
  const counts = open.reduce<Partial<Record<Severity, number>>>((acc, severity) => ({ ...acc, [severity]: (acc[severity] ?? 0) + 1 }), {});
  const riskTotal = open.filter((severity) => severity !== "info").length;
  return (
    <>
      <PageTitle
        title="Overview"
        icon={PAGE_ICON.overview}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <ScanCounters data={data} />
            <ButtonLink href="/app/targets/new" kind="shade" icon={Plus}>
              Add a target
            </ButtonLink>
            <ButtonLink href="/app/scans/new" icon={Play}>New scan</ButtonLink>
          </div>
        }
      >
        <RangePicker current={range} />
      </PageTitle>
      <GettingStarted steps={steps} />

      <div className="grid gap-8 xl:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={Gauge}>Health score</SectionTitle>
          </div>
          <HealthCard score={healthScore(open)} data={data} range={range} />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={ShieldAlert}>Open findings</SectionTitle>
            <p className="mb-3 text-sm text-fg-4">{riskTotal} in all</p>
          </div>
          <RiskTiles counts={counts} />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <StatBar href="/app/findings?status=accepted" label="Accepted" value={data.accepted} icon={ShieldCheck} />
            <StatBar href="/app/findings?status=fixed" label={`Fixed, last ${RANGE_LABEL[range].toLowerCase()}`} value={data.closedInRange} icon={CircleCheck} good />
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-3">
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={Radar}>Recent scans</SectionTitle>
            <Link href="/app/targets" className="sl-link mb-3 text-sm">
              All targets
            </Link>
          </div>
          <RecentScans scans={scans} />
        </section>
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={ListChecks}>New findings</SectionTitle>
            <Link href="/app/findings" className="sl-link mb-3 text-sm">
              All findings
            </Link>
          </div>
          <RecentRisks data={data} range={range} />
        </section>
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={Telescope}>Subdomains found</SectionTitle>
            <p className="mb-3 text-sm text-fg-4">{subdomains.live} live</p>
          </div>
          {subdomains.rows.length ? (
            <ul className={rowsClass}>
              {subdomains.rows.map((item) => (
                <li key={item.id}>
                  <Link href={`/app/targets/${item.targetId}#subdomains`} className={`flex items-center gap-3 px-4 py-3 ${rowLinkClass}`}>
                    <IconTile icon={Telescope} size="s" />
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
