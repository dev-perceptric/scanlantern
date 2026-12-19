import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cell, Section, Sheet, StatStrip, TitleCell, type Column, type StatItem } from "@/components/app/Kit";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { Activity, CalendarClock, CircleCheck, Clock, Gauge, Globe, ListChecks, Play, Plus, Radar, ShieldAlert, ShieldCheck, Telescope } from "lucide-react";
import { PAGE_ICON, SEVERITY_ICON, TRIGGER_ICON } from "@/components/icons";
import { ButtonLink, Empty, SeverityBadge, timeAgo } from "@/components/ui";
import { GettingStarted, type StartStep } from "@/components/app/GettingStarted";
import { countChannels } from "@/lib/alerts";
import { requireWorkspace } from "@/lib/auth";
import { REPEATING } from "@/lib/plans";
import type { Severity } from "@/lib/findings";
import { RANGES, RANGE_DAYS, RANGE_LABEL, RANGE_SINCE, SEVERITY_WEIGHT, healthBand, healthScore, isRange, type Range } from "@/lib/health";
import { dashboardData, listScans, listTargets, recentSubdomains, type DashboardData, type ScanRow } from "@/lib/queries";

export const metadata: Metadata = { title: "Overview" };

const RECENT_SCANS = 6;
const DAY_MS = 86_400_000;

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

function RangePicker({ current }: { readonly current: Range }): ReactNode {
  return (
    <nav aria-label="Time range" className="sl-seg">
      {RANGES.map((range) => (
        <Link key={range} href={`/app?range=${range}`} aria-current={range === current ? "true" : undefined}>
          {RANGE_LABEL[range]}
        </Link>
      ))}
    </nav>
  );
}

function ScoreSub({ now, then, range }: { readonly now: number; readonly then: number; readonly range: Range }): string {
  const change = now - then;
  if (!change) return `${healthBand(now).label}, same as ${RANGE_SINCE[range]}`;
  return `${healthBand(now).label}, ${change > 0 ? "up" : "down"} ${Math.abs(change)} from ${RANGE_SINCE[range]}`;
}

const NEW_FINDING_COLUMNS: readonly Column[] = [
  { label: "Severity", icon: ShieldAlert, width: "120px" },
  { label: "Finding", icon: ListChecks },
  { label: "Points", icon: Gauge, align: "right", width: "90px" },
];

function NewFindings({ data, range }: { readonly data: DashboardData; readonly range: Range }): ReactNode {
  const rows = data.recentRisks.length ? data.recentRisks : data.topIssues;
  return (
    <Sheet columns={NEW_FINDING_COLUMNS} label="New findings" empty={rows.length ? undefined : `No new findings in the last ${RANGE_LABEL[range].toLowerCase()}.`}>
      {rows.map((risk) => (
        <tr key={risk.id}>
          <Cell>
            <SeverityBadge severity={risk.severity} />
          </Cell>
          <TitleCell href={`/app/findings/${risk.id}`} sub={risk.host}>
            {risk.title}
          </TitleCell>
          <Cell num>-{SEVERITY_WEIGHT[risk.severity]}</Cell>
        </tr>
      ))}
    </Sheet>
  );
}

const SCAN_COLUMNS: readonly Column[] = [
  { label: "Target", icon: Globe },
  { label: "Status", icon: Activity, width: "120px" },
  { label: "Started", icon: Clock, width: "130px" },
];

function RecentScans({ scans }: { readonly scans: readonly ScanRow[] }): ReactNode {
  return (
    <Sheet columns={SCAN_COLUMNS} label="Recent scans" empty={scans.length ? undefined : "No scans yet."}>
      {scans.map((scan) => (
        <tr key={scan.id}>
          <TitleCell href={`/app/scans/${scan.id}`} icon={TRIGGER_ICON[scan.trigger] ?? Radar} sub={TRIGGER_LABEL[scan.trigger] ?? "Scan"}>
            {scan.host}
          </TitleCell>
          <Cell>
            <ScanStatus status={scan.status} />
          </Cell>
          <Cell muted>{timeAgo(scan.createdAt)}</Cell>
        </tr>
      ))}
    </Sheet>
  );
}

const SUBDOMAIN_COLUMNS: readonly Column[] = [
  { label: "Subdomain", icon: Telescope },
  { label: "Under", icon: Globe, width: "170px" },
  { label: "Seen", icon: Clock, width: "110px" },
];

function Subdomains({ rows }: { readonly rows: Awaited<ReturnType<typeof recentSubdomains>>["rows"] }): ReactNode {
  return (
    <Sheet columns={SUBDOMAIN_COLUMNS} label="Subdomains found" empty={rows.length ? undefined : "None yet. Each scan of a main domain looks for them."}>
      {rows.map((item) => (
        <tr key={item.id}>
          <TitleCell href={`/app/targets/${item.targetId}#subdomains`}>
            <span className="inline-flex flex-wrap items-center gap-2 font-mono text-[12.5px]">
              {item.host}
              {item.isNew ? <span className="sl-chip sl-chip--lamp">New</span> : null}
            </span>
          </TitleCell>
          <Cell mono muted>{item.rootHost}</Cell>
          <Cell muted>{timeAgo(item.firstSeenAt)}</Cell>
        </tr>
      ))}
    </Sheet>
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
  const score = healthScore(open);
  const stats: readonly StatItem[] = [
    { label: "Health score", value: score, icon: Gauge, tone: "lamp", sub: ScoreSub({ now: score, then: healthScore(data.openThen), range }) },
    { label: "Critical", value: counts.critical ?? 0, icon: SEVERITY_ICON.critical, tone: "critical", href: "/app/findings?status=open&severity=critical" },
    { label: "High", value: counts.high ?? 0, icon: SEVERITY_ICON.high, tone: "high", href: "/app/findings?status=open&severity=high" },
    { label: "Medium", value: counts.medium ?? 0, icon: SEVERITY_ICON.medium, tone: "medium", href: "/app/findings?status=open&severity=medium" },
    { label: "Low", value: counts.low ?? 0, icon: SEVERITY_ICON.low, tone: "low", href: "/app/findings?status=open&severity=low" },
    { label: "Accepted", value: data.accepted, icon: ShieldCheck, href: "/app/findings?status=accepted" },
    { label: `Fixed, ${RANGE_LABEL[range].toLowerCase()}`, value: data.closedInRange, icon: CircleCheck, tone: "ok", href: "/app/findings?status=fixed" },
  ];
  return (
    <>
      <PageTitle
        title="Overview"
        icon={PAGE_ICON.overview}
        action={
          <>
            <RangePicker current={range} />
            <ButtonLink href="/app/targets/new" kind="shade" icon={Plus}>
              Add a target
            </ButtonLink>
            <ButtonLink href="/app/scans/new" icon={Play}>New scan</ButtonLink>
          </>
        }
      >
        <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/app/scans" className="inline-flex items-center gap-1.5 hover:text-fg-1">
            <Radar size={14} aria-hidden="true" className={data.running ? "sl-spin text-lamp-ink" : ""} />
            {data.running} running
          </Link>
          <Link href="/app/schedules" className="inline-flex items-center gap-1.5 hover:text-fg-1">
            <CalendarClock size={14} aria-hidden="true" />
            {data.scheduled} scheduled
          </Link>
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert size={14} aria-hidden="true" />
            {riskTotal} open findings
          </span>
        </span>
      </PageTitle>
      <GettingStarted steps={steps} />
      <StatStrip items={stats} />
      <div className="mt-8">
        <Section icon={ListChecks} title="New findings" meta={<Link href="/app/findings" className="sl-link">All findings</Link>}>
          <NewFindings data={data} range={range} />
        </Section>
      </div>
      <div className="mt-8 grid gap-8 xl:grid-cols-2">
        <Section icon={Radar} title="Recent scans" meta={<Link href="/app/scans" className="sl-link">All scans</Link>}>
          <RecentScans scans={scans} />
        </Section>
        <Section icon={Telescope} title="Subdomains found" meta={`${subdomains.live} live`}>
          <Subdomains rows={subdomains.rows} />
        </Section>
      </div>
    </>
  );
}
