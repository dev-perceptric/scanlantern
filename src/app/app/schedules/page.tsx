import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarClock, Clock, Globe, KeyRound, Repeat, Save, SquareCheck } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { Cell, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanChecklist } from "@/components/app/ScanPicker";
import { ScheduleFields } from "@/components/app/ScheduleFields";
import { CheckAll } from "@/components/app/TimeZoneSelect";
import { Empty, buttonClass, panelClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { fastestSchedule, planFor, type Plan, type Schedule } from "@/lib/plans";
import { listTargets, type TargetRow } from "@/lib/queries";
import { DEFAULT_TIME_ZONE, describeSchedule, formatRun } from "@/lib/schedule";
import { describeChecks } from "@/lib/scans";
import { setSchedules } from "../actions";

export const metadata: Metadata = { title: "Schedules" };

/** Soonest next scan first, then targets without a schedule by name. */
const byNextScan = (a: TargetRow, b: TargetRow): number =>
  (a.nextRunAt?.getTime() ?? Number.POSITIVE_INFINITY) - (b.nextRunAt?.getTime() ?? Number.POSITIVE_INFINITY) || a.host.localeCompare(b.host);

const firstPick = (plan: Plan): Schedule => (plan.schedules.includes("weekly") ? "weekly" : fastestSchedule(plan) ?? "off");

const COLUMNS: readonly Column[] = [
  { label: "Pick", icon: SquareCheck, align: "center", width: "56px" },
  { label: "Target", icon: Globe },
  { label: "Repeats", icon: Repeat },
  { label: "Next scan", icon: CalendarClock, width: "220px" },
  { label: "Last scan", icon: Clock, width: "130px" },
];

function Repeats({ target }: { readonly target: TargetRow }): ReactNode {
  if (target.schedule === "off" || !target.scheduleStart) return <span className="text-fg-4">Off</span>;
  const timeZone = target.scheduleTz ?? DEFAULT_TIME_ZONE;
  return (
    <>
      <span className="text-fg-2">{describeSchedule({ schedule: target.schedule, start: target.scheduleStart, timeZone })}</span>
      <span className="block text-xs text-fg-4">
        {timeZone.replaceAll("_", " ")}, {describeChecks(target.scheduleChecks).toLowerCase()}
      </span>
    </>
  );
}

function NextScan({ target }: { readonly target: TargetRow }): ReactNode {
  if (!target.nextRunAt) return <span className="text-fg-4">None</span>;
  if (!target.verifiedAt || target.verifyLapsed) return <span className="sl-chip sl-chip--lamp"><KeyRound aria-hidden="true" />Needs proof</span>;
  return (
    <>
      <span className="text-fg-2">{formatRun(target.nextRunAt, target.scheduleTz ?? DEFAULT_TIME_ZONE)}</span>
      <span className="block text-xs text-fg-4">{timeAgo(target.nextRunAt)}</span>
    </>
  );
}

export default async function SchedulesPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const query = await searchParams;
  const targets = [...(await listTargets(workspace.id))].sort(byNextScan);
  const plan = planFor(workspace.plan);
  const editable = canEdit(workspace);
  const scheduled = targets.filter((target) => target.nextRunAt).length;
  const count = Number(param(query.count) ?? "0");
  const ok = param(query.ok) === "saved" ? `Schedule saved for ${count} target${count === 1 ? "" : "s"}.` : undefined;
  return (
    <>
      <PageTitle title="Schedules" icon={PAGE_ICON.schedules}>
        {scheduled} of {targets.length} target{targets.length === 1 ? "" : "s"} scan on their own, one after another.
      </PageTitle>
      <Flash error={param(query.error)} ok={ok} />
      {targets.length ? (
        <form action={setSchedules}>
          <Section
            icon={Globe}
            title="Targets"
            meta={
              <label className="inline-flex items-center gap-2">
                <CheckAll disabled={!editable} />
                Check all
              </label>
            }
          >
            <Sheet columns={COLUMNS} label="Target schedules" minWidth="720px">
              {targets.map((target) => (
                <tr key={target.id}>
                  <Cell align="center">
                    <input type="checkbox" name="targetId" value={target.id} disabled={!editable} aria-label={`Check ${target.host}`} className="size-4 align-middle" />
                  </Cell>
                  <TitleCell href={`/app/targets/${target.id}#schedule`} icon={Globe}>
                    <span className="font-mono text-[12.5px]">{target.host}</span>
                  </TitleCell>
                  <Cell>
                    <Repeats target={target} />
                  </Cell>
                  <Cell>
                    <NextScan target={target} />
                  </Cell>
                  <Cell muted>{timeAgo(target.lastScanAt)}</Cell>
                </tr>
              ))}
            </Sheet>
          </Section>
          {editable ? (
            <div className="mt-8">
              <Section icon={CalendarClock} title="Set a schedule" meta="For the checked targets">
                <div className={`space-y-5 p-5 ${panelClass}`}>
                  <ScheduleFields plan={plan} values={{ schedule: firstPick(plan), start: null, timeZone: workspace.timeZone }} disabled={false} wide />
                  <ScanChecklist checks={null} disabled={false} plan={plan} />
                  <p className="text-sm text-fg-4">Weekly scans repeat on the start day&apos;s weekday. Monthly scans repeat on its date.</p>
                  <button type="submit" className={buttonClass("primary")}>
                    <Save aria-hidden="true" />
                    Save for checked targets
                  </button>
                </div>
              </Section>
            </div>
          ) : null}
        </form>
      ) : (
        <Empty title="No targets yet" icon={CalendarClock}>
          <p>
            <Link href="/app/targets/new" className="sl-link">
              Add a target
            </Link>{" "}
            first, then set when it scans.
          </p>
        </Empty>
      )}
    </>
  );
}
