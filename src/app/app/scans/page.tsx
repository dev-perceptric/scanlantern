import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FileText, Play, Radar } from "lucide-react";
import { PAGE_ICON, TRIGGER_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { ButtonLink, Empty, panelClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { listScans } from "@/lib/queries";
import { describeChecks } from "@/lib/scans";

export const metadata: Metadata = { title: "Scans" };

const SCAN_LIST_LIMIT = 100;

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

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
        <div className={`overflow-x-auto ${panelClass}`}>
          <table className="sl-table min-w-[720px]">
            <thead>
              <tr>
                <th>Target</th>
                <th>Scans</th>
                <th>How it started</th>
                <th>Status</th>
                <th>Started</th>
                <th>
                  <span className="sr-only">Report</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {scans.map((scan) => {
                const Trigger = TRIGGER_ICON[scan.trigger] ?? Radar;
                return (
                <tr key={scan.id}>
                  <td className="sl-cell-host">
                    <Link href={`/app/scans/${scan.id}`} className="text-fg-1">
                      {scan.host}
                    </Link>
                  </td>
                  <td>{describeChecks(scan.checks)}</td>
                  <td>
                    <span className="inline-flex items-center gap-2">
                      <Trigger size={15} className="text-fg-4" aria-hidden="true" />
                      {TRIGGER_LABEL[scan.trigger] ?? "Scan"}
                    </span>
                  </td>
                  <td>
                    <ScanStatus status={scan.status} />
                  </td>
                  <td className="text-fg-4">{timeAgo(scan.createdAt)}</td>
                  <td className="text-right">
                    {scan.status === "done" ? (
                      <Link href={`/app/report?target=${scan.targetId}`} className="sl-link inline-flex items-center gap-1.5 text-xs">
                        <FileText size={14} aria-hidden="true" />
                        Report
                      </Link>
                    ) : null}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No scans yet" icon={Radar}>
          <p>Start one with New scan. You can scan now or set a schedule.</p>
        </Empty>
      )}
    </>
  );
}
