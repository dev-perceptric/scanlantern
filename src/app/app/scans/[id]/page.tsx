import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { PageTitle, type IdParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SCANNERS, SCANNER_LABEL } from "@/lib/findings";
import { getScan, looksLikeId, scanFindingCounts } from "@/lib/queries";

export const metadata: Metadata = { title: "Scan" };

const STEP_TEXT: Readonly<Record<string, string>> = {
  pending: "Waiting",
  running: "Running now",
  done: "Done",
  failed: "Didn't finish",
  skipped: "Skipped",
};

const STEP_DOT: Readonly<Record<string, string>> = {
  pending: "bg-line",
  running: "bg-lamp animate-pulse",
  done: "bg-emerald-500",
  failed: "bg-sev-critical",
  skipped: "bg-line",
};

export default async function ScanPage({ params }: { readonly params: IdParams }): Promise<ReactNode> {
  const { id } = await params;
  const { workspace } = await requireWorkspace();
  if (!looksLikeId(id)) notFound();
  const scan = await getScan(workspace.id, id);
  if (!scan) notFound();
  const active = scan.status === "queued" || scan.status === "running";
  const counts = scan.status === "done" ? await scanFindingCounts(scan.id) : undefined;
  const steps = SCANNERS.map((scanner) => scan.steps.find((step) => step.scanner === scanner) ?? { scanner, status: "pending" as const });
  return (
    <>
      {active ? <AutoRefresh /> : null}
      <p className="mb-2 text-sm">
        <Link href={`/app/targets/${scan.targetId}`} className="text-slate underline">
          {scan.host}
        </Link>
      </p>
      <PageTitle title={`Scan of ${scan.host}`}>
        <span className="flex items-center gap-2">
          <ScanStatus status={scan.status} /> Started {timeAgo(scan.startedAt ?? scan.createdAt)}
          {scan.finishedAt ? `, finished ${timeAgo(scan.finishedAt)}` : ""}.
        </span>
      </PageTitle>
      {scan.status === "queued" ? <p className="mb-6 text-slate">Your scan is in line. It will start soon.</p> : null}
      {active ? <p className="mb-6 text-slate">A full scan takes 5 to 20 minutes. You can leave this page. We'll email you if we find anything serious.</p> : null}
      {scan.error ? <p className="mb-6 rounded-md bg-red-50 px-4 py-3 text-red-900">{scan.error}</p> : null}
      <ol className="divide-y divide-line rounded-lg bg-white">
        {steps.map((step, index) => (
          <li key={step.scanner} className="flex items-center gap-4 px-5 py-4">
            <span className="w-6 text-right font-bold text-slate">{index + 1}</span>
            <span className={`h-3 w-3 rounded-full ${STEP_DOT[step.status] ?? "bg-line"}`} aria-hidden="true" />
            <span className="flex-1 font-semibold">{SCANNER_LABEL[step.scanner as keyof typeof SCANNER_LABEL] ?? step.scanner /* written by the worker */}</span>
            <span className="text-sm text-slate">
              {STEP_TEXT[step.status]}
              {"found" in step && step.found !== undefined && step.status === "done" ? `, ${step.found} found` : ""}
              {"note" in step && step.note ? `. ${step.note}` : ""}
            </span>
          </li>
        ))}
      </ol>
      {counts ? (
        <div className="mt-8 flex flex-wrap items-center gap-4 rounded-lg bg-white p-5">
          <p className="flex-1">
            This scan saw {counts.seen} problem{counts.seen === 1 ? "" : "s"}, {counts.isNew} of them new.
          </p>
          <ButtonLink href={`/app/findings?target=${scan.targetId}`}>See findings</ButtonLink>
        </div>
      ) : null}
    </>
  );
}
