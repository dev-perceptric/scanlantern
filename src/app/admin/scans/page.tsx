import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, Building2, Clock, Globe, HeartPulse, ListChecks, MoreHorizontal, Radar, Square } from "lucide-react";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Cell, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { timeAgo } from "@/components/ui";
import { ADMIN_ROWS, adminScans, isScanFilter, requireAdmin, type ScanFilter } from "@/lib/admin";
import { STEP_LABEL, isStepName } from "@/lib/scans";
import { cancelScan } from "../actions";

export const metadata: Metadata = { title: "Scans" };

const FILTERS: readonly { readonly id: ScanFilter; readonly label: string }[] = [
  { id: "active", label: "Running and waiting" },
  { id: "failed", label: "Failed" },
  { id: "all", label: "All" },
];

const COLUMNS: readonly Column[] = [
  { label: "Host", icon: Globe },
  { label: "Workspace", icon: Building2, width: "180px" },
  { label: "Status", icon: Activity, width: "120px" },
  { label: "Worker log", icon: ListChecks },
  { label: "Last beat", icon: HeartPulse, width: "120px" },
  { label: "Started", icon: Clock, width: "120px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "90px" },
];

const stepName = (step: string | null): string => (step && isStepName(step) ? STEP_LABEL[step] : "");

export default async function AdminScans({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  await requireAdmin();
  const query = await searchParams;
  const raw = param(query.filter) ?? "active";
  const filter: ScanFilter = isScanFilter(raw) ? raw : "active";
  const scans = await adminScans(filter);
  const back = `/admin/scans?filter=${filter}`;
  return (
    <>
      {filter === "active" && scans.length ? <AutoRefresh /> : null}
      <PageTitle title="Scans" icon={Radar}>
        Scans across every workspace, up to {ADMIN_ROWS}. A stopped scan drops what it found.
      </PageTitle>
      <Flash error={param(query.error)} ok={param(query.ok)} />
      <div className="mb-4 flex gap-1" role="group" aria-label="Show">
        {FILTERS.map((item) => (
          <Link key={item.id} href={`/admin/scans?filter=${item.id}`} aria-current={item.id === filter ? "page" : undefined} className={`sl-btn sl-btn--compact ${item.id === filter ? "" : "sl-btn--ghost"}`}>
            {item.label}
          </Link>
        ))}
      </div>
      <Sheet columns={COLUMNS} label="Scans" minWidth="980px" empty={scans.length ? undefined : "Nothing here right now."}>
        {scans.map((scan) => {
          const active = scan.status === "queued" || scan.status === "running";
          const note = scan.error ?? (scan.status === "running" ? `Running ${stepName(scan.step)}` : stepName(scan.step));
          return (
            <tr key={scan.id}>
              <TitleCell icon={Radar} sub={scan.trigger}>
                <span className="font-mono text-[13px]">{scan.host}</span>
              </TitleCell>
              <Cell>
                <Link href={`/admin/workspaces/${scan.workspaceId}`} className="sl-link">
                  {scan.workspace}
                </Link>
              </Cell>
              <Cell>
                <ScanStatus status={scan.status} />
              </Cell>
              <Cell muted>{note}</Cell>
              <Cell muted>{scan.status === "running" ? timeAgo(scan.heartbeatAt) : ""}</Cell>
              <Cell muted>{timeAgo(scan.startedAt ?? scan.createdAt)}</Cell>
              <Cell align="right">
                {active ? (
                  <form action={cancelScan}>
                    <input type="hidden" name="scanId" value={scan.id} />
                    <input type="hidden" name="back" value={back} />
                    <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact">
                      <Square aria-hidden="true" />
                      Stop
                    </button>
                  </form>
                ) : null}
              </Cell>
            </tr>
          );
        })}
      </Sheet>
    </>
  );
}
