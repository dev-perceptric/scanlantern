import type { ReactNode } from "react";
import { Field, inputClass, timeAgo } from "../ui";
import { SCHEDULES, SCHEDULE_LABEL, type Plan, type Schedule } from "@/lib/plans";
import { DEFAULT_TIME_ZONE, defaultStart, describeSchedule, formatRun, timeZones } from "@/lib/schedule";
import { describeChecks } from "@/lib/scans";
import { TimeZoneSelect } from "./TimeZoneSelect";

const DATE_LENGTH = 10;
const TIME_START = 11;

export interface ScheduleValues {
  readonly schedule: Schedule;
  /** Saved first run, or null to offer tomorrow at 2 AM. */
  readonly start: string | null;
  /** Saved zone, or null to use the browser's zone. */
  readonly timeZone: string | null;
}

/** The repeat, start day, clock time and time zone fields of a schedule form. `wide` puts them in one row on big screens. */
export function ScheduleFields({ plan, values, disabled, wide = false, repeatingOnly = false, only }: {
  readonly plan: Plan;
  readonly values: ScheduleValues;
  readonly disabled: boolean;
  readonly wide?: boolean;
  /** Leave out "Off", for forms where turning the schedule off makes no sense. */
  readonly repeatingOnly?: boolean;
  /** Offer only these repeats. */
  readonly only?: readonly Schedule[];
}): ReactNode {
  const timeZone = values.timeZone ?? DEFAULT_TIME_ZONE;
  const start = values.start ?? defaultStart(timeZone);
  return (
    <div className={`grid grid-cols-1 gap-4 ${wide ? "sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]" : ""}`}>
      <Field label="Repeat">
        <select name="schedule" defaultValue={values.schedule} disabled={disabled} className={inputClass}>
          {SCHEDULES.filter((schedule) => (!repeatingOnly || schedule !== "off") && (!only || only.includes(schedule))).map((schedule) => (
            <option key={schedule} value={schedule} disabled={!plan.schedules.includes(schedule)}>
              {SCHEDULE_LABEL[schedule]}
              {plan.schedules.includes(schedule) ? "" : " (upgrade)"}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts on">
          <input type="date" name="startDate" defaultValue={start.slice(0, DATE_LENGTH)} required disabled={disabled} className={inputClass} />
        </Field>
        <Field label="At">
          <input type="time" name="startTime" defaultValue={start.slice(TIME_START)} required disabled={disabled} className={inputClass} />
        </Field>
      </div>
      <Field label="Time zone">
        <TimeZoneSelect zones={timeZones()} value={timeZone} detect={values.timeZone === null} disabled={disabled} className={inputClass} />
      </Field>
    </div>
  );
}

/** What a saved schedule does, in words: how it repeats and when it runs next. */
export function ScheduleSummary({ values, checks, nextRunAt, verified }: {
  readonly values: ScheduleValues;
  readonly checks: readonly string[] | null;
  readonly nextRunAt: Date | null;
  readonly verified: boolean;
}): ReactNode {
  const timeZone = values.timeZone ?? DEFAULT_TIME_ZONE;
  if (values.schedule === "off" || !values.start) return <p className="text-sm text-fg-4">Off. This target scans only when you start a scan.</p>;
  return (
    <div className="space-y-1 text-sm">
      <p className="text-fg-2">
        {describeSchedule({ schedule: values.schedule, start: values.start, timeZone })}, {timeZone.replaceAll("_", " ")} time.
      </p>
      <p className="text-fg-4">Runs {describeChecks(checks).toLowerCase()}.</p>
      {nextRunAt ? (
        <p className="text-fg-4">
          Next scan {formatRun(nextRunAt, timeZone)} ({timeAgo(nextRunAt)}).
        </p>
      ) : null}
      {verified ? null : <p className="text-fg-4">Scans start once you prove you own this target.</p>}
    </div>
  );
}
