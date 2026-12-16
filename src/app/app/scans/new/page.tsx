import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Braces, CalendarClock, Check, Globe, KeyRound, Lock, Play, Swords, Zap } from "lucide-react";
import { STEP_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { AttackConsent, ScanCards } from "@/components/app/ScanPicker";
import { ScheduleFields } from "@/components/app/ScheduleFields";
import { CheckAll } from "@/components/app/TimeZoneSelect";
import { Empty, SectionTitle, buttonClass, panelClass } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { fastestSchedule, isSchedule, planFor, type Plan, type Schedule } from "@/lib/plans";
import { listTargets, looksLikeId, type TargetRow } from "@/lib/queries";
import { DEFAULT_TIME_ZONE, checkRule, describeSchedule, formatRun, type ScheduleRule } from "@/lib/schedule";
import { SCAN_INFO, STEP_LABEL, isPickable, stepAllowed, stepsFor, wantsAttack, type StepName } from "@/lib/scans";
import { startScans } from "../../actions";

export const metadata: Metadata = { title: "New scan" };

const WIZARD_STEPS = ["scans", "targets", "review"] as const;
type WizardStep = (typeof WIZARD_STEPS)[number];
const WIZARD_LABEL: Readonly<Record<WizardStep, string>> = { scans: "Pick scans", targets: "Pick targets", review: "Review" };

type Query = Awaited<SearchParams>;

/** Everything picked so far. It travels in the address bar from step to step. */
interface Picks {
  readonly checks: readonly StepName[];
  readonly targetIds: readonly string[];
  readonly when: "now" | "schedule";
  readonly schedule: Schedule;
  readonly startDate: string;
  readonly startTime: string;
  readonly timeZone: string;
}

const list = (value: string | string[] | undefined): readonly string[] => [value ?? []].flat();

const firstPick = (plan: Plan): Schedule => (plan.schedules.includes("weekly") ? "weekly" : fastestSchedule(plan) ?? "once");

function readPicks(query: Query, plan: Plan): Picks {
  const schedule = param(query.schedule) ?? "";
  return {
    checks: list(query.checks).filter(isPickable),
    targetIds: [...list(query.targetId), ...list(query.target)].filter(looksLikeId),
    when: param(query.when) === "schedule" ? "schedule" : "now",
    schedule: isSchedule(schedule) && schedule !== "off" ? schedule : firstPick(plan),
    startDate: param(query.startDate) ?? "",
    startTime: param(query.startTime) ?? "",
    timeZone: param(query.timeZone) ?? "",
  };
}

const ruleOf = (picks: Picks): ScheduleRule => ({ schedule: picks.schedule, start: `${picks.startDate}T${picks.startTime}`, timeZone: picks.timeZone });

/** The picks as address-bar pairs, so Back links and hidden fields carry them. */
function pickPairs(picks: Picks, upTo: WizardStep): readonly (readonly [string, string])[] {
  const scans = picks.checks.map((name) => ["checks", name] as const);
  const targets = picks.targetIds.map((id) => ["targetId", id] as const);
  if (upTo === "scans") return [...scans, ...targets];
  const when: readonly (readonly [string, string])[] = [
    ["when", picks.when], ["schedule", picks.schedule], ["startDate", picks.startDate], ["startTime", picks.startTime], ["timeZone", picks.timeZone],
  ];
  return [...scans, ...targets, ...when.filter(([, value]) => value)];
}

const stepHref = (step: WizardStep, picks: Picks, upTo: WizardStep): string =>
  `/app/scans/new?${new URLSearchParams([["step", step], ...pickPairs(picks, upTo).map(([name, value]) => [name, value])]).toString()}`;

function Hidden({ pairs }: { readonly pairs: readonly (readonly [string, string])[] }): ReactNode {
  return pairs.map(([name, value]) => <input key={`${name}=${value}`} type="hidden" name={name} value={value} />);
}

function StepBar({ current }: { readonly current: WizardStep }): ReactNode {
  const at = WIZARD_STEPS.indexOf(current);
  return (
    <ol className={`mb-8 grid gap-px overflow-hidden sm:grid-cols-3 ${panelClass} bg-line`} aria-label="Steps">
      {WIZARD_STEPS.map((step, index) => (
        <li key={step} aria-current={step === current ? "step" : undefined} className={`relative flex items-center gap-3 bg-bg-7 px-5 py-4 text-sm font-semibold ${index <= at ? "text-fg-1" : "text-fg-4"}`}>
          <span className={`grid size-7 place-items-center rounded-full font-mono text-xs ${index < at ? "bg-ok/15 text-ok" : ""} ${index === at ? "bg-lamp text-on-signal" : ""} ${index > at ? "bg-bg-6 text-fg-4" : ""}`}>
            {index < at ? <Check size={15} strokeWidth={2.6} aria-hidden="true" /> : index + 1}
          </span>
          {WIZARD_LABEL[step]}
          {index === at ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-lamp" aria-hidden="true" /> : null}
        </li>
      ))}
    </ol>
  );
}

function ScansStep({ picks, plan }: { readonly picks: Picks; readonly plan: Plan }): ReactNode {
  return (
    <form action="/app/scans/new" method="get">
      <input type="hidden" name="step" value="targets" />
      <Hidden pairs={picks.targetIds.map((id) => ["targetId", id] as const)} />
      <ScanCards checks={picks.checks.length ? picks.checks : null} plan={plan} />
      <div className="mt-8 flex gap-3">
        <button type="submit" className={buttonClass("primary")}>
          Next: pick targets
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

function TargetRows({ targets, picked }: { readonly targets: readonly TargetRow[]; readonly picked: readonly string[] }): ReactNode {
  return (
    <div className={`overflow-x-auto ${panelClass}`}>
      <table className="sl-table min-w-[480px]">
        <thead>
          <tr>
            <th className="w-10">
              <CheckAll disabled={false} />
            </th>
            <th>Target</th>
            <th>Last scan</th>
          </tr>
        </thead>
        <tbody>
          {targets.map((target) => {
            const ready = Boolean(target.verifiedAt) && !target.verifyLapsed;
            return (
              <tr key={target.id}>
                <td>
                  <input type="checkbox" name="targetId" value={target.id} defaultChecked={ready && picked.includes(target.id)} disabled={!ready} aria-label={`Scan ${target.host}`} className="size-4" />
                </td>
                <td className="sl-cell-host">
                  <span className="inline-flex items-center gap-2 text-fg-1">
                    <Globe size={15} className="text-fg-4" aria-hidden="true" />
                    {target.host}
                  </span>
                  {ready ? null : <span className="sl-chip sl-chip--lamp ml-3"><KeyRound aria-hidden="true" />Needs proof</span>}
                  {target.hasApi ? <span className="sl-chip ml-3"><Braces aria-hidden="true" />API</span> : null}
                </td>
                <td className="text-fg-4">{target.lastScanAt ? target.lastScanAt.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Never"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TargetsStep({ picks, targets, plan, savedZone }: { readonly picks: Picks; readonly targets: readonly TargetRow[]; readonly plan: Plan; readonly savedZone: string | null }): ReactNode {
  const hasStart = Boolean(picks.startDate && picks.startTime);
  return (
    <form action="/app/scans/new" method="get" className="space-y-8">
      <input type="hidden" name="step" value="review" />
      <Hidden pairs={picks.checks.map((name) => ["checks", name] as const)} />
      <section>
        <SectionTitle icon={Globe}>Targets</SectionTitle>
        <TargetRows targets={targets} picked={picks.targetIds} />
      </section>
      <section className={`space-y-5 p-6 sm:p-8 ${panelClass}`}>
        <SectionTitle icon={CalendarClock}>When</SectionTitle>
        <div className="flex flex-wrap gap-6">
          <label className="flex cursor-pointer items-center gap-3 rounded-md bg-bg-6 px-4 py-3 font-semibold text-fg-1 shadow-[inset_0_0_0_1px_var(--line)] has-[:checked]:shadow-[0_0_0_1.5px_var(--lamp)]">
            <input type="radio" name="when" value="now" defaultChecked={picks.when === "now"} className="size-4" />
            <Zap size={16} className="text-lamp-ink" aria-hidden="true" />
            Start now
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-md bg-bg-6 px-4 py-3 font-semibold text-fg-1 shadow-[inset_0_0_0_1px_var(--line)] has-[:checked]:shadow-[0_0_0_1.5px_var(--lamp)]">
            <input type="radio" name="when" value="schedule" defaultChecked={picks.when === "schedule"} className="size-4" />
            <CalendarClock size={16} className="text-lamp-ink" aria-hidden="true" />
            On a schedule
          </label>
        </div>
        <p className="text-sm text-fg-4">The fields below only count when you pick a schedule.</p>
        <ScheduleFields
          plan={plan}
          values={{ schedule: picks.schedule, start: hasStart ? `${picks.startDate}T${picks.startTime}` : null, timeZone: picks.timeZone || savedZone }}
          disabled={false}
          wide
          repeatingOnly
        />
      </section>
      <div className="flex flex-wrap gap-3">
        <Link href={stepHref("scans", picks, "scans")} className={buttonClass("shade")}>
          <ArrowLeft aria-hidden="true" />
          Back
        </Link>
        <button type="submit" className={buttonClass("primary")}>
          Next: review
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

function ReviewRow({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="grid gap-2 px-6 py-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-sm font-bold text-fg-4">{label}</dt>
      <dd className="text-fg-2">{children}</dd>
    </div>
  );
}

function ReviewStep({ picks, targets, firstRun }: { readonly picks: Picks; readonly targets: readonly TargetRow[]; readonly firstRun: Date | null }): ReactNode {
  const steps = stepsFor(picks.checks);
  const timeZone = picks.timeZone || DEFAULT_TIME_ZONE;
  const action = picks.when === "schedule" ? "Save schedule" : `Start ${targets.length === 1 ? "scan" : `${targets.length} scans`}`;
  return (
    <form action={startScans} className="space-y-8">
      <Hidden pairs={pickPairs(picks, "review")} />
      <dl className={`divide-y divide-line ${panelClass}`}>
        <ReviewRow label="Scans">
          <ul className="space-y-1">
            {steps.map((name) => {
              const Icon = STEP_ICON[name];
              return (
                <li key={name} className="flex items-center gap-2">
                  <Icon size={15} className="text-fg-4" aria-hidden="true" />
                  {STEP_LABEL[name]} <span className="text-sm text-fg-4">({SCAN_INFO[name].time.toLowerCase()})</span>
                </li>
              );
            })}
          </ul>
        </ReviewRow>
        <ReviewRow label={targets.length === 1 ? "Target" : `${targets.length} targets`}>
          <ul className="space-y-1 font-mono text-sm">
            {targets.map((target) => (
              <li key={target.id}>{target.host}</li>
            ))}
          </ul>
        </ReviewRow>
        <ReviewRow label="When">
          {picks.when === "schedule" && firstRun ? (
            <>
              {describeSchedule(ruleOf(picks))}, {timeZone.replaceAll("_", " ")} time.
              <span className="block text-sm text-fg-4">First scan {formatRun(firstRun, timeZone)}.</span>
            </>
          ) : (
            "Right away. Scans run one after another."
          )}
        </ReviewRow>
      </dl>
      {wantsAttack(steps) ? (
        <section className={`space-y-4 p-6 shadow-[inset_3px_0_0_var(--high)] sm:p-8 ${panelClass}`}>
          <SectionTitle icon={Swords}>Before these scans run</SectionTitle>
          <p className="text-sm text-fg-3">
            Attack and API scans send real attack requests to every form, link and endpoint they find. Run them on a staging copy if you can. On a live site,
            expect test entries in forms and databases, emails from contact forms and alerts from your firewall.
          </p>
          {steps.includes("api") && targets.some((target) => !target.hasApi) ? (
            <p className="text-sm text-fg-3">
              The API scan skips {targets.filter((target) => !target.hasApi).map((target) => target.host).join(", ")}: no API is set up there yet. Set it up on the
              target&apos;s page.
            </p>
          ) : null}
          <AttackConsent required />
        </section>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Link href={stepHref("targets", picks, "review")} className={buttonClass("shade")}>
          <ArrowLeft aria-hidden="true" />
          Back
        </Link>
        <button type="submit" className={buttonClass("primary")}>
          {picks.when === "schedule" ? <CalendarClock aria-hidden="true" /> : <Play aria-hidden="true" />}
          {action}
        </button>
      </div>
    </form>
  );
}

/** Works out which step to show. A step with missing picks sends you back to the step that needs them, with a note. */
function resolveStep(asked: string, picks: Picks, chosen: readonly TargetRow[], plan: Plan): { readonly step: WizardStep; readonly error?: string; readonly firstRun: Date | null } {
  if (asked !== "targets" && asked !== "review") return { step: "scans", firstRun: null };
  if (!picks.checks.length) return { step: "scans", error: "Pick at least one scan.", firstRun: null };
  const lockedPick = picks.checks.find((name) => !stepAllowed(name, plan));
  if (lockedPick) return { step: "scans", error: `The ${STEP_LABEL[lockedPick]} comes with paid plans.`, firstRun: null };
  if (asked === "targets") return { step: "targets", firstRun: null };
  if (!chosen.length) return { step: "targets", error: "Pick at least one verified target.", firstRun: null };
  if (picks.when === "now") return { step: "review", firstRun: null };
  const checked = checkRule(ruleOf(picks));
  return checked.ok ? { step: "review", firstRun: checked.next } : { step: "targets", error: checked.error, firstRun: null };
}

export default async function NewScanPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const query = await searchParams;
  const plan = planFor(workspace.plan);
  const picks = readPicks(query, plan);
  const targets = await listTargets(workspace.id);
  const chosen = targets.filter((target) => picks.targetIds.includes(target.id) && target.verifiedAt && !target.verifyLapsed);
  const { step, error, firstRun } = resolveStep(param(query.step) ?? "", picks, chosen, plan);
  const intro: Readonly<Record<WizardStep, string>> = {
    scans: "Pick what to check. Every scan except the attack and API scans is safe to run on live sites.",
    targets: "Pick the targets to scan, then start now or set a schedule.",
    review: "Check everything, then start.",
  };
  if (!canEdit(workspace)) {
    return (
      <>
        <PageTitle title="New scan" icon={Play} />
        <Empty title="Your role can only view this workspace" icon={Lock}>
          <p>Ask an owner or admin to start scans.</p>
        </Empty>
      </>
    );
  }
  if (!targets.length) {
    return (
      <>
        <PageTitle title="New scan" icon={Play} />
        <Empty title="Add a target first" icon={Globe}>
          <p>
            <Link href="/app/targets/new" className="sl-link">
              Add a domain or server you own
            </Link>
            , prove you own it, then come back to scan it.
          </p>
        </Empty>
      </>
    );
  }
  return (
    <>
      <PageTitle title="New scan" icon={Play}>{intro[step]}</PageTitle>
      <StepBar current={step} />
      <Flash error={error ?? param(query.error)} />
      {step === "scans" ? <ScansStep picks={picks} plan={plan} /> : null}
      {step === "targets" ? <TargetsStep picks={picks} targets={targets} plan={plan} savedZone={workspace.timeZone} /> : null}
      {step === "review" ? <ReviewStep picks={picks} targets={chosen} firstRun={firstRun} /> : null}
    </>
  );
}
