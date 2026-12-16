import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarClock, Globe, KeyRound, Save } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanChecklist } from "@/components/app/ScanPicker";
import { ScheduleFields } from "@/components/app/ScheduleFields";
import { CheckAll } from "@/components/app/TimeZoneSelect";
import { Empty, SectionTitle, buttonClass, panelClass, timeAgo } from "@/components/ui";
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
        {scheduled} of {targets.length} target{targets.length === 1 ? "" : "s"} scan on their own. Scans start at the time you pick and run one after another.
      </PageTitle>
      <Flash error={param(query.error)} ok={ok} />
      {targets.length ? (
        <form action={setSchedules} className="space-y-6">
          {editable ? (
            <section className={`p-6 sm:p-8 ${panelClass}`}>
              <SectionTitle icon={CalendarClock}>Set a schedule</SectionTitle>
              <p className="-mt-1 mb-5 text-sm text-fg-3">Check the targets below, pick when to scan them, then save. Weekly scans repeat on the start day&apos;s weekday. Monthly scans repeat on its date.</p>
              <ScheduleFields plan={plan} values={{ schedule: firstPick(plan), start: null, timeZone: workspace.timeZone }} disabled={false} wide />
              <div className="mt-5">
                <ScanChecklist checks={null} disabled={false} plan={plan} />
              </div>
              <button type="submit" className={`mt-6 ${buttonClass("primary")}`}>
                <Save aria-hidden="true" />
                Save for checked targets
              </button>
            </section>
          ) : null}
          <div className={`overflow-x-auto ${panelClass}`}>
            <table className="sl-table min-w-[720px]">
              <thead>
                <tr>
                  <th className="w-10">
                    <CheckAll disabled={!editable} />
                  </th>
                  <th>Target</th>
                  <th>Repeats</th>
                  <th>Next scan</th>
                  <th>Last scan</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((target) => (
                  <tr key={target.id}>
                    <td>
                      <input type="checkbox" name="targetId" value={target.id} disabled={!editable} aria-label={`Check ${target.host}`} className="size-4" />
                    </td>
                    <td className="sl-cell-host">
                      <Link href={`/app/targets/${target.id}#schedule`} className="inline-flex items-center gap-2 text-fg-1">
                        <Globe size={15} className="text-fg-4" aria-hidden="true" />
                        {target.host}
                      </Link>
                    </td>
                    <td>
                      <Repeats target={target} />
                    </td>
                    <td>
                      <NextScan target={target} />
                    </td>
                    <td className="text-fg-4">{timeAgo(target.lastScanAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
