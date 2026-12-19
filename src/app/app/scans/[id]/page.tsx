import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Activity, ArrowLeft, ArrowRight, CalendarCheck, CircleDashed, Clock, FileText, Globe, ListChecks, Radar, ScanSearch, Settings2, Sparkles, Zap } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { SCAN_STATE_ICON, STEP_ICON, TRIGGER_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { PageTitle, type IdParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, Notice, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { getScan, looksLikeId, scanFindingCounts } from "@/lib/queries";
import { STEP_LABEL, describeChecks, stepsFor, type StepName } from "@/lib/scans";

export const metadata: Metadata = { title: "Scan" };

const STEP_TEXT: Readonly<Record<string, string>> = {
  pending: "Waiting",
  running: "Running",
  done: "Done",
  failed: "Didn't finish",
  skipped: "Skipped",
};

/** Worker step status to the row's data-state. */
const STEP_STATE: Readonly<Record<string, string>> = {
  pending: "queued",
  running: "running",
  done: "done",
  failed: "failed",
  skipped: "queued",
};

const STATE_TEXT_CLASS: Readonly<Record<string, string>> = {
  running: "text-lamp-ink",
  done: "text-ok",
  failed: "text-critical",
};

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

const STEP_COLUMNS: readonly Column[] = [
  { label: "Step", icon: ListChecks, width: "240px" },
  { label: "Result", icon: FileText },
  { label: "Status", icon: Activity, width: "150px" },
];

/** The note under a step: how many it found, then the worker's note. */
function stepNote(step: { readonly status: string; readonly found?: number; readonly note?: string }): string {
  const found = step.status === "done" && step.found !== undefined ? `${step.found.toLocaleString("en-US")} found` : "";
  return [found, step.note ?? ""].filter(Boolean).join(". ");
}

export default async function ScanPage({ params }: { readonly params: IdParams }): Promise<ReactNode> {
  const { id } = await params;
  const { workspace } = await requireWorkspace();
  if (!looksLikeId(id)) notFound();
  const scan = await getScan(workspace.id, id);
  if (!scan) notFound();
  const active = scan.status === "queued" || scan.status === "running";
  const counts = scan.status === "done" ? await scanFindingCounts(scan.id) : undefined;
  // The worker writes every step when it starts, so a queued scan has none yet. Older scans keep the steps they ran.
  const steps = scan.steps.length ? scan.steps : stepsFor(scan.checks).map((scanner) => ({ scanner, status: "pending" as const }));
  const Trigger = TRIGGER_ICON[scan.trigger] ?? Radar;
  return (
    <>
      {active ? <AutoRefresh /> : null}
      <p className="mb-4 text-sm">
        <Link href={`/app/targets/${scan.targetId}`} className="inline-flex items-center gap-2 font-mono text-fg-3 hover:text-fg-1">
          <ArrowLeft size={15} aria-hidden="true" />
          {scan.host}
        </Link>
      </p>
      <PageTitle
        title={`Scan of ${scan.host}`}
        icon={Radar}
        action={counts ? <ButtonLink href={`/app/findings?target=${scan.targetId}`} icon={ArrowRight}>See findings</ButtonLink> : null}
      >
        <span className="inline-flex flex-wrap items-center gap-3">
          <ScanStatus status={scan.status} /> Started {timeAgo(scan.startedAt ?? scan.createdAt)}
          {scan.finishedAt ? `, finished ${timeAgo(scan.finishedAt)}` : ""}.
        </span>
      </PageTitle>
      {active ? (
        <div className="mb-6">
          <Notice kind="lamp">
            {scan.status === "queued" ? "Your scan is in line. It will start soon. " : ""}A full scan takes 5 to 20 minutes. You can leave this page. We&apos;ll email you if we find anything serious.
          </Notice>
        </div>
      ) : null}
      {scan.error ? (
        <div className="mb-6">
          <Notice kind="error">{scan.error}</Notice>
        </div>
      ) : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <Section icon={ListChecks} title="Steps" meta={`${steps.length} step${steps.length === 1 ? "" : "s"}`}>
            <Sheet columns={STEP_COLUMNS} label="Scan steps" minWidth="560px">
              {steps.map((step) => {
                const StepIcon = STEP_ICON[step.scanner as StepName] ?? ScanSearch; // written by the worker
                const StateIcon = SCAN_STATE_ICON[step.status] ?? CircleDashed;
                const state = STEP_STATE[step.status] ?? "queued";
                return (
                  <tr key={step.scanner} data-state={state}>
                    <TitleCell icon={StepIcon}>{STEP_LABEL[step.scanner as StepName] ?? step.scanner /* written by the worker */}</TitleCell>
                    <Cell muted>{stepNote(step)}</Cell>
                    <Cell>
                      <span className={`inline-flex items-center gap-1.5 ${STATE_TEXT_CLASS[step.status] ?? "text-fg-4"}`}>
                        <StateIcon size={14} aria-hidden="true" strokeWidth={2.2} className={step.status === "running" ? "sl-spin" : undefined} />
                        {STEP_TEXT[step.status] ?? step.status}
                      </span>
                    </Cell>
                  </tr>
                );
              })}
            </Sheet>
          </Section>
        </div>
        <aside className="min-w-0">
          <Section icon={Settings2} title="Details">
            <Props>
              <Prop icon={Globe} label="Target">
                <Link href={`/app/targets/${scan.targetId}`} className="sl-link font-mono text-[13px]">{scan.host}</Link>
              </Prop>
              <Prop icon={Activity} label="Status">
                <ScanStatus status={scan.status} />
              </Prop>
              <Prop icon={Trigger} label="How it started">{TRIGGER_LABEL[scan.trigger] ?? "Scan"}</Prop>
              <Prop icon={Zap} label="Scans">{describeChecks(scan.checks)}</Prop>
              <Prop icon={Clock} label="Started">{timeAgo(scan.startedAt ?? scan.createdAt)}</Prop>
              <Prop icon={CalendarCheck} label="Finished">{scan.finishedAt ? timeAgo(scan.finishedAt) : null}</Prop>
              {counts ? <Prop icon={ListChecks} label="Problems seen">{counts.seen}</Prop> : null}
              {counts ? <Prop icon={Sparkles} label="New">{counts.isNew}</Prop> : null}
            </Props>
          </Section>
        </aside>
      </div>
    </>
  );
}
