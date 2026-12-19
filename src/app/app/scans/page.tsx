import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, Clock, FileText, Globe, ListChecks, MoreHorizontal, Play, Radar, Zap } from "lucide-react";
import { Cell, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON, TRIGGER_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, Empty, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { listScans } from "@/lib/queries";
import { describeChecks } from "@/lib/scans";

export const metadata: Metadata = { title: "Scans" };

const SCAN_LIST_LIMIT = 100;

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

const COLUMNS: readonly Column[] = [
  { label: "Target", icon: Globe },
  { label: "Scans", icon: ListChecks },
  { label: "How it started", icon: Zap, width: "160px" },
  { label: "Status", icon: Activity, width: "120px" },
  { label: "Started", icon: Clock, width: "120px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "100px" },
];

export default async function ScansPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const query = await searchParams;
  const scans = await listScans(workspace.id, undefined, SCAN_LIST_LIMIT);
  const active = scans.some((scan) => scan.status === "queued" || scan.status === "running");
  const count = Number(param(query.count) ?? "0");
  const ok = param(query.ok) === "started" ? `Started ${count} scan${count === 1 ? "" : "s"}. They run one after another.` : undefined;
  return (
    <>
      {active ? <AutoRefresh /> : null}
      <PageTitle title="Scans" icon={PAGE_ICON.scans} action={canEdit(workspace) ? <ButtonLink href="/app/scans/new" icon={Play}>New scan</ButtonLink> : null}>
        Your last {SCAN_LIST_LIMIT} scans, newest first.
      </PageTitle>
      <Flash error={param(query.error)} ok={ok} />
      {scans.length ? (
        <Sheet columns={COLUMNS} label="Scans" minWidth="760px">
          {scans.map((scan) => {
            const Trigger = TRIGGER_ICON[scan.trigger] ?? Radar;
            return (
              <tr key={scan.id}>
                <TitleCell href={`/app/scans/${scan.id}`} icon={Globe}>
                  <span className="font-mono text-[13px]">{scan.host}</span>
                </TitleCell>
                <Cell>{describeChecks(scan.checks)}</Cell>
                <Cell>
                  <span className="inline-flex items-center gap-2">
                    <Trigger size={14} className="text-fg-4" aria-hidden="true" />
                    {TRIGGER_LABEL[scan.trigger] ?? "Scan"}
                  </span>
                </Cell>
                <Cell>
                  <ScanStatus status={scan.status} />
                </Cell>
                <Cell muted>{timeAgo(scan.createdAt)}</Cell>
                <Cell align="right">
                  {scan.status === "done" ? (
                    <Link href={`/app/report?target=${scan.targetId}`} className="sl-link inline-flex items-center gap-1.5 text-xs">
                      <FileText size={14} aria-hidden="true" />
                      Report
                    </Link>
                  ) : null}
                </Cell>
              </tr>
            );
          })}
        </Sheet>
      ) : (
        <Empty title="No scans yet" icon={Radar}>
          <p>Start one with New scan. You can scan now or set a schedule.</p>
        </Empty>
      )}
    </>
  );
}
