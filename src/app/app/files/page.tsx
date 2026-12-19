import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Braces, Clock, FileScan, FileText, Gauge, HardDrive, History, ListChecks, ScanSearch, ShieldCheck, Upload, Weight } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { FileScanForm } from "@/components/app/FileScanForm";
import { PageTitle } from "@/components/app/PageTitle";
import { Empty, Notice, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { SOURCE_LABEL, VERDICT_CHIP, VERDICT_LABEL, fileSize } from "@/lib/file-labels";
import { fileQuota, listFileScans } from "@/lib/file-scans";
import { planFor } from "@/lib/plans";

export const metadata: Metadata = { title: "File scan" };

const RECENT = 50;
const PERCENT = 100;

const COLUMNS: readonly Column[] = [
  { label: "Verdict", icon: ShieldCheck, width: "120px" },
  { label: "File", icon: FileText },
  { label: "Size", icon: HardDrive, align: "right", width: "110px" },
  { label: "Findings", icon: ListChecks, align: "right", width: "110px" },
  { label: "Source", icon: Upload, width: "160px" },
  { label: "Scanned", icon: Clock, width: "120px" },
];

export default async function FilesPage(): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const plan = planFor(workspace.plan);
  const [quota, scans] = await Promise.all([fileQuota(workspace.id, plan), listFileScans(workspace.id, { limit: RECENT })]);
  const usedUp = quota.used >= quota.limit;
  const running = scans.some((scan) => scan.status === "queued" || scan.status === "scanning");
  const usedShare = Math.min(PERCENT, (quota.used / Math.max(quota.limit, 1)) * PERCENT);
  return (
    <>
      <PageTitle title="File scan" icon={PAGE_ICON.files}>
        Check any file for viruses and risky content before you open it or let it in.
      </PageTitle>
      {running ? <AutoRefresh /> : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <Section icon={Upload} title="Scan a file">
            <div className="space-y-4">
              {canEdit(workspace) && !usedUp ? <FileScanForm maxMb={plan.fileMb} /> : null}
              {usedUp ? <Notice kind="lamp">You used all {quota.limit.toLocaleString("en-US")} file scans for this month. <Link href="/app/billing" className="sl-link">See plans</Link></Notice> : null}
              {canEdit(workspace) ? null : <Notice>Viewers can see results but can't scan files.</Notice>}
            </div>
          </Section>
        </div>
        <aside className="min-w-0">
          <Section icon={Gauge} title="This month">
            <Props>
              <Prop icon={Gauge} label="Used">
                <span className="w-full">
                  <span className="sl-num text-fg-1">{quota.used.toLocaleString("en-US")}</span>
                  <span className="text-fg-4"> of {quota.limit.toLocaleString("en-US")} scans</span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-bg-6" aria-hidden="true">
                    <span className="block h-full rounded-full bg-lamp" style={{ width: `${usedShare}%` }} />
                  </span>
                </span>
              </Prop>
              <Prop icon={Weight} label="Max size">{plan.fileMb} MB a file</Prop>
              <Prop icon={ScanSearch} label="Checks">ClamAV, YARA malware rules, hidden programs, Office macros, PDF scripts, adult images</Prop>
              <Prop icon={Braces} label="API">
                <Link href="/app/api#files" className="sl-link">Scan from your own app</Link>
              </Prop>
            </Props>
          </Section>
        </aside>
      </div>
      <div className="mt-8">
        <Section icon={History} title="Recent scans" meta={scans.length ? `${scans.length} file${scans.length === 1 ? "" : "s"}` : undefined}>
          {scans.length ? (
            <Sheet columns={COLUMNS} label="Recent file scans" minWidth="720px">
              {scans.map((scan) => (
                <tr key={scan.id}>
                  <Cell>
                    {scan.verdict ? <span className={VERDICT_CHIP[scan.verdict]}>{VERDICT_LABEL[scan.verdict]}</span> : <span className="sl-chip">{scan.status === "failed" ? "Failed" : "Scanning"}</span>}
                  </Cell>
                  <TitleCell href={`/app/files/${scan.id}`} icon={FileText}>{scan.fileName || "Unnamed file"}</TitleCell>
                  <Cell num>{fileSize(scan.size)}</Cell>
                  <Cell num>{scan.findings.length}</Cell>
                  <Cell muted>{SOURCE_LABEL[scan.source] ?? scan.source}</Cell>
                  <Cell muted>{timeAgo(scan.createdAt)}</Cell>
                </tr>
              ))}
            </Sheet>
          ) : (
            <Empty title="No files scanned yet" icon={FileScan}>Drop a file above to see how a result looks.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
