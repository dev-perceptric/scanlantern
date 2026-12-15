import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultStart, describeSchedule, isTimeZone, nextRun, parseStart, toStart, type ScheduleRule } from "../src/lib/schedule";

const at = (iso: string): Date => new Date(iso);
const next = (rule: ScheduleRule, after: string): string | undefined => nextRun(rule, at(after))?.toISOString();

test("daily runs come at the same clock time each day", () => {
  const rule: ScheduleRule = { schedule: "daily", start: "2026-01-01T02:00", timeZone: "UTC" };
  assert.equal(next(rule, "2026-03-10T05:00:00Z"), "2026-03-11T02:00:00.000Z");
  assert.equal(next(rule, "2025-06-01T00:00:00Z"), "2026-01-01T02:00:00.000Z");
});

test("a run that is due now moves to the next one", () => {
  const rule: ScheduleRule = { schedule: "daily", start: "2026-01-01T02:00", timeZone: "UTC" };
  assert.equal(next(rule, "2026-01-05T02:00:00Z"), "2026-01-06T02:00:00.000Z");
});

test("weekly runs keep local time across a clock change", () => {
  const rule: ScheduleRule = { schedule: "weekly", start: "2026-03-02T02:00", timeZone: "America/New_York" };
  assert.equal(next(rule, "2026-03-01T00:00:00Z"), "2026-03-02T07:00:00.000Z");
  assert.equal(next(rule, "2026-03-10T00:00:00Z"), "2026-03-16T06:00:00.000Z");
});

test("monthly runs on the 31st use the last day of short months and don't drift", () => {
  const rule: ScheduleRule = { schedule: "monthly", start: "2026-01-31T09:30", timeZone: "UTC" };
  assert.equal(next(rule, "2026-02-01T00:00:00Z"), "2026-02-28T09:30:00.000Z");
  assert.equal(next(rule, "2026-03-01T00:00:00Z"), "2026-03-31T09:30:00.000Z");
  assert.equal(next(rule, "2028-02-01T00:00:00Z"), "2028-02-29T09:30:00.000Z");
});

test("quarterly runs come every 3 months", () => {
  const rule: ScheduleRule = { schedule: "quarterly", start: "2026-01-15T00:00", timeZone: "Europe/London" };
  assert.equal(next(rule, "2026-02-01T00:00:00Z"), "2026-04-14T23:00:00.000Z");
  assert.equal(next(rule, "2027-01-20T00:00:00Z"), "2027-04-14T23:00:00.000Z");
});

test("a one-time scan runs once, then never again", () => {
  const rule: ScheduleRule = { schedule: "once", start: "2026-12-20T15:20", timeZone: "America/Sao_Paulo" };
  assert.equal(next(rule, "2026-12-01T00:00:00Z"), "2026-12-20T18:20:00.000Z");
  assert.equal(next(rule, "2026-12-20T18:20:00Z"), undefined);
});

test("off and broken rules have no next run", () => {
  assert.equal(next({ schedule: "off", start: "2026-01-01T02:00", timeZone: "UTC" }, "2026-01-01T00:00:00Z"), undefined);
  assert.equal(next({ schedule: "daily", start: "2026-02-30T02:00", timeZone: "UTC" }, "2026-01-01T00:00:00Z"), undefined);
  assert.equal(next({ schedule: "daily", start: "2026-01-01T02:00", timeZone: "Mars/Base" }, "2026-01-01T00:00:00Z"), undefined);
  assert.equal(parseStart("2026-01-01 02:00"), null);
  assert.equal(isTimeZone("Asia/Tokyo"), true);
  assert.equal(isTimeZone(""), false);
});

test("start times convert to and from the zone's clock", () => {
  assert.equal(toStart(at("2026-07-01T12:45:00Z"), "America/Los_Angeles"), "2026-07-01T05:45");
  assert.equal(defaultStart("Asia/Tokyo", at("2026-12-15T20:00:00Z")), "2026-12-17T02:00");
});

test("rules read as plain sentences", () => {
  const rule = (schedule: ScheduleRule["schedule"], start: string): string => describeSchedule({ schedule, start, timeZone: "UTC" });
  assert.equal(rule("weekly", "2026-12-21T02:00"), "Every Monday at 2:00 AM");
  assert.equal(rule("daily", "2026-12-21T14:05"), "Every day at 2:05 PM");
  assert.equal(rule("monthly", "2026-12-02T00:30"), "Every month on the 2nd at 12:30 AM");
  assert.equal(rule("quarterly", "2026-12-31T12:00"), "Every 3 months on the 31st (or the last day of shorter months) at 12:00 PM");
  assert.equal(rule("once", "2026-12-20T15:20"), "Once, on Sun, Dec 20, 2026 at 3:20 PM");
  assert.equal(rule("off", "2026-12-20T15:20"), "Off");
});
