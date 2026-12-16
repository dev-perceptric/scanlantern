import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, CircleDashed, ListChecks, Radar, ScanSearch } from "lucide-react";
import { SCAN_STATE_ICON, STEP_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { PageTitle, type IdParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, IconTile, Notice, panelClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { getScan, looksLikeId, scanFindingCounts } from "@/lib/queries";
import { STEP_LABEL, stepsFor, type StepName } from "@/lib/scans";

export const metadata: Metadata = { title: "Scan" };

const STEP_TEXT: Readonly<Record<string, string>> = {
  pending: "Waiting",
  running: "Running",
  done: "Done",
  failed: "Didn't finish",
  skipped: "Skipped",
};

/** Worker step status to the ScanSteps data-state. */
const STEP_STATE: Readonly<Record<string, string>> = {
  pending: "queued",
  running: "running",
  done: "done",
  failed: "failed",
  skipped: "queued",
};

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
  return (
    <>
      {active ? <AutoRefresh /> : null}
      <p className="mb-4 text-sm">
        <Link href={`/app/targets/${scan.targetId}`} className="inline-flex items-center gap-2 font-mono text-fg-3 hover:text-fg-1">
          <ArrowLeft size={15} aria-hidden="true" />
          {scan.host}
        </Link>
      </p>
      <PageTitle title={`Scan of ${scan.host}`} icon={Radar}>
        <span className="flex flex-wrap items-center gap-3">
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
      <ol className="sl-steps">
        {steps.map((step) => {
          const StepIcon = STEP_ICON[step.scanner as StepName] ?? ScanSearch; // written by the worker
          const StateIcon = SCAN_STATE_ICON[step.status] ?? CircleDashed;
          const state = STEP_STATE[step.status] ?? "queued";
          return (
            <li key={step.scanner} className="sl-step" data-state={state}>
              <IconTile icon={StepIcon} size="s" tone={state === "running" ? "lamp" : "default"} />
              <span className="sl-step__name">{STEP_LABEL[step.scanner as StepName] ?? step.scanner /* written by the worker */}</span>
              <span className="sl-step__note">{stepNote(step)}</span>
              <span className="sl-step__state">
                <StateIcon aria-hidden="true" strokeWidth={2.2} className={step.status === "running" ? "sl-spin" : undefined} />
                {STEP_TEXT[step.status] ?? step.status}
              </span>
            </li>
          );
        })}
      </ol>
      {counts ? (
        <div className={`mt-8 flex flex-wrap items-center gap-4 p-5 ${panelClass}`}>
          <IconTile icon={ListChecks} tone="lamp" />
          <p className="flex-1 text-fg-2">
            This scan saw {counts.seen} problem{counts.seen === 1 ? "" : "s"}, {counts.isNew} of them new.
          </p>
          <ButtonLink href={`/app/findings?target=${scan.targetId}`} icon={ArrowRight}>See findings</ButtonLink>
        </div>
      ) : null}
    </>
  );
}
