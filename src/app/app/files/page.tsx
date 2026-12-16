import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Braces, FileScan, History } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { FileScanForm } from "@/components/app/FileScanForm";
import { PageTitle } from "@/components/app/PageTitle";
import { Empty, Notice, SectionTitle, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { VERDICT_CHIP, VERDICT_LABEL, fileSize } from "@/lib/file-labels";
import { fileQuota, listFileScans } from "@/lib/file-scans";
import { planFor } from "@/lib/plans";

export const metadata: Metadata = { title: "File scan" };

const RECENT = 50;
const PERCENT = 100;

export default async function FilesPage(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const plan = planFor(workspace.plan);
  const [quota, scans] = await Promise.all([fileQuota(workspace.id, plan), listFileScans(workspace.id, { limit: RECENT })]);
  const usedUp = quota.used >= quota.limit;
  const running = scans.some((scan) => scan.status === "queued" || scan.status === "scanning");
  return (
    <>
      <PageTitle title="File scan" icon={PAGE_ICON.files}>
        Check any file for viruses and risky content before you open it or let it into your systems: email attachments, customer uploads, downloads.
      </PageTitle>
      {running ? <AutoRefresh /> : null}
      <section className="mb-12 grid gap-8 lg:grid-cols-[1fr_18rem]">
        <div>
          {canEdit(workspace) && !usedUp ? <FileScanForm maxMb={plan.fileMb} /> : null}
          {usedUp ? <Notice kind="lamp">You used all {quota.limit.toLocaleString("en-US")} file scans for this month. <Link href="/app/billing" className="sl-link">See plans</Link></Notice> : null}
          {canEdit(workspace) ? null : <Notice>Viewers can see results but can't scan files.</Notice>}
        </div>
        <aside className="space-y-5 text-sm text-fg-3">
          <div>
            <p className="sl-label mb-2">This month</p>
            <p className="text-fg-1"><span className="title-3">{quota.used.toLocaleString("en-US")}</span> of {quota.limit.toLocaleString("en-US")} scans</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-6" aria-hidden="true">
              <div className="h-full rounded-full bg-lamp" style={{ width: `${Math.min(PERCENT, (quota.used / Math.max(quota.limit, 1)) * PERCENT)}%` }} />
            </div>
          </div>
          <p>Each file is checked by the ClamAV virus engine, thousands of YARA malware rules, our checks for hidden programs, Office macros and PDF scripts, and a model that spots adult images.</p>
          <p className="flex items-start gap-2">
            <Braces size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-lamp-ink" />
            <span>Scan files from your own app with the <Link href="/app/api#files" className="sl-link">API</Link>.</span>
          </p>
        </aside>
      </section>
      <section>
        <SectionTitle icon={History}>Recent scans</SectionTitle>
        {scans.length ? (
          <ul className={rowsClass}>
            {scans.map((scan) => (
              <li key={scan.id}>
                <Link href={`/app/files/${scan.id}`} className={`flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 ${rowLinkClass}`}>
                  <span className="w-24 shrink-0">
                    {scan.verdict ? <span className={VERDICT_CHIP[scan.verdict]}>{VERDICT_LABEL[scan.verdict]}</span> : <span className="sl-chip">{scan.status === "failed" ? "Failed" : "Scanning"}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-fg-1">{scan.fileName || "Unnamed file"}</span>
                    <span className="block text-sm text-fg-4">
                      {[fileSize(scan.size), scan.findings.length ? `${scan.findings.length} finding${scan.findings.length === 1 ? "" : "s"}` : "", scan.source === "app" ? "" : "API"].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="text-sm text-fg-4">{timeAgo(scan.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No files scanned yet" icon={FileScan}>Drop a file above to see how a result looks.</Empty>
        )}
      </section>
    </>
  );
}
