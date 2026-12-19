import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, Building2, Clock, Globe, Mail, MoreHorizontal, NotebookPen, Plus, Save, ShieldAlert } from "lucide-react";
import { Cell, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, buttonClass, inputClass, timeAgo } from "@/components/ui";
import { ABUSE_LABEL, ABUSE_STATUSES, abuseReports, isAbuseStatus, requireAdmin, type AbuseStatus } from "@/lib/admin";
import { ABUSE_EMAIL } from "@/lib/scanner-info";
import { logAbuseReport, setAbuseStatus } from "../actions";

export const metadata: Metadata = { title: "Abuse" };

const COLUMNS: readonly Column[] = [
  { label: "Host", icon: Globe },
  { label: "Reporter", icon: Mail, width: "200px" },
  { label: "Workspace", icon: Building2, width: "170px" },
  { label: "Received", icon: Clock, width: "120px" },
  { label: "Status", icon: Activity, width: "260px" },
];

const CHIP: Readonly<Record<AbuseStatus, string>> = { open: "sl-chip sl-chip--critical", paused: "sl-chip sl-chip--lamp", closed: "sl-chip" };

export default async function AdminAbuse({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  await requireAdmin();
  const query = await searchParams;
  const raw = param(query.status) ?? "all";
  const status: AbuseStatus | "all" = isAbuseStatus(raw) ? raw : "all";
  const reports = await abuseReports(status);
  return (
    <>
      <PageTitle title="Abuse" icon={ShieldAlert}>
        Reports sent to {ABUSE_EMAIL}, logged by hand. Marking one Target paused pauses its target and stops its scans.
      </PageTitle>
      <Flash error={param(query.error)} ok={param(query.ok)} />
      <div className="space-y-10">
        <Section icon={Plus} title="Log a report">
          <form action={logAbuseReport} className="grid gap-4 md:grid-cols-[1fr_1fr]">
            <Field label="Host" hint="We link it to the newest target with this exact host.">
              <input name="host" required placeholder="shop.example.com" className={inputClass} />
            </Field>
            <Field label="Reporter" hint="Who sent it: an email, a company or a ticket number.">
              <input name="reporter" required maxLength={200} placeholder="abuse@isp.example" className={inputClass} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Notes">
                <textarea name="notes" rows={3} maxLength={4000} placeholder="What they say happened, and when." className={inputClass} />
              </Field>
            </div>
            <div>
              <button type="submit" className={buttonClass("primary")}>
                <NotebookPen aria-hidden="true" />
                Log report
              </button>
            </div>
          </form>
        </Section>
        <Section
          icon={ShieldAlert}
          title="Reports"
          meta={
            <span className="flex gap-1">
              {(["all", ...ABUSE_STATUSES] as const).map((item) => (
                <Link key={item} href={`/admin/abuse?status=${item}`} aria-current={item === status ? "page" : undefined} className={`sl-btn sl-btn--compact ${item === status ? "" : "sl-btn--ghost"}`}>
                  {item === "all" ? "All" : ABUSE_LABEL[item]}
                </Link>
              ))}
            </span>
          }
        >
          <Sheet columns={COLUMNS} label="Abuse reports" minWidth="900px" empty={reports.length ? undefined : "No reports here."}>
            {reports.map((report) => (
              <tr key={report.id}>
                <TitleCell icon={Globe} sub={report.notes || undefined}>
                  <span className="font-mono text-[13px]">{report.host}</span>
                </TitleCell>
                <Cell muted>{report.reporter}</Cell>
                <Cell>
                  {report.workspaceId ? (
                    <Link href={`/admin/workspaces/${report.workspaceId}`} className="sl-link">
                      {report.workspace}
                    </Link>
                  ) : (
                    <span className="text-fg-5">No match</span>
                  )}
                </Cell>
                <Cell muted>{timeAgo(report.receivedAt)}</Cell>
                <Cell>
                  <form action={setAbuseStatus} className="flex items-center gap-2">
                    <input type="hidden" name="reportId" value={report.id} />
                    <span className={CHIP[report.status]}>{ABUSE_LABEL[report.status]}</span>
                    <select name="status" defaultValue={report.status} aria-label={`Status for ${report.host}`} className={`${inputClass} w-28 py-1 text-xs`}>
                      {ABUSE_STATUSES.map((item) => (
                        <option key={item} value={item} disabled={item === "paused" && !report.targetId}>
                          {ABUSE_LABEL[item]}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact sl-btn--icon" title="Save status" aria-label="Save status">
                      <Save aria-hidden="true" />
                    </button>
                  </form>
                </Cell>
              </tr>
            ))}
          </Sheet>
        </Section>
      </div>
    </>
  );
}
