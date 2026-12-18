import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarClock, Download, FileText, Link2, Mail, Plus, Send, Trash2 } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScheduleFields } from "@/components/app/ScheduleFields";
import { Empty, Field, Notice, SectionTitle, buttonClass, inputClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { planFor } from "@/lib/plans";
import { listTags, listTargets } from "@/lib/queries";
import {
  MAX_RECIPIENTS,
  REPORT_KINDS,
  REPORT_KIND_LABEL,
  REPORT_KIND_TEXT,
  REPORT_SCHEDULES,
  linkUrl,
  listLinks,
  listReportSchedules,
  listReports,
  type ReportRow,
  type ReportScope,
} from "@/lib/reports";
import { describeSchedule, formatRun } from "@/lib/schedule";
import { deleteReportSchedule, revokeLink, saveReportSchedule, sendScheduleNow } from "../report-actions";

export const metadata: Metadata = { title: "Reports" };

const OK_TEXT: Readonly<Record<string, string>> = {
  queued: "Making the PDF. It shows below in a moment.",
  sending: "Sending the report now. It shows below once it's out.",
  scheduled: "Report schedule saved.",
  unscheduled: "Report schedule removed.",
  revoked: "Link turned off. Anyone who opens it now sees a not-found page.",
};

const KB = 1024;

const STATUS_CHIP: Readonly<Record<ReportRow["status"], { readonly label: string; readonly className: string }>> = {
  queued: { label: "Waiting", className: "sl-chip" },
  running: { label: "Making", className: "sl-chip sl-chip--lamp" },
  done: { label: "Ready", className: "sl-chip sl-chip--ok" },
  failed: { label: "Failed", className: "sl-chip sl-chip--critical" },
};

function scopeText(scope: ReportScope, hosts: ReadonlyMap<string, string>): string {
  if (scope.targetId) return hosts.get(scope.targetId) ?? "A removed target";
  return scope.tag ? `targets and findings tagged ${scope.tag}` : "all targets";
}

function NewLink({ token }: { readonly token: string }): ReactNode {
  return (
    <div className="mb-8">
      <Notice kind="ok">
        <span className="block font-semibold">Share link made. Copy it now: we only show it once.</span>
        <input readOnly value={linkUrl(token)} aria-label="Share link" className={`${inputClass} mt-3 font-mono text-sm`} />
      </Notice>
    </div>
  );
}

function ScheduleForm({ targets, tags }: { readonly targets: readonly { readonly id: string; readonly host: string }[]; readonly tags: readonly string[] }): ReactNode {
  return (
    <form id="new-schedule" action={saveReportSchedule} className={`space-y-5 p-5 ${panelClass}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" hint="Shown in the email subject. Like the client's name.">
          <input name="name" maxLength={80} placeholder="Acme Dental monthly" className={inputClass} />
        </Field>
        <Field label="Report">
          <select name="kind" defaultValue="executive" className={inputClass}>
            {REPORT_KINDS.map((kind) => (
              <option key={kind} value={kind}>{REPORT_KIND_LABEL[kind]}</option>
            ))}
          </select>
        </Field>
        <Field label="Target">
          <select name="target" defaultValue="" className={inputClass}>
            <option value="">All targets</option>
            {targets.map((target) => (
              <option key={target.id} value={target.id}>{target.host}</option>
            ))}
          </select>
        </Field>
        <Field label="Or a tag" hint="Used when no target is picked.">
          <select name="tag" defaultValue="" className={inputClass}>
            <option value="">Any</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Send to" hint={`Up to ${MAX_RECIPIENTS} email addresses, split with commas.`}>
        <textarea name="recipients" rows={2} required placeholder="owner@client.com, it@client.com" className={inputClass} />
      </Field>
      <ScheduleFields plan={planFor("msp")} values={{ schedule: "monthly", start: null, timeZone: null }} disabled={false} wide only={REPORT_SCHEDULES} />
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Save schedule
      </button>
    </form>
  );
}

export default async function ReportsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const [schedules, reports, links, targets, tags] = await Promise.all([
    listReportSchedules(workspace.id),
    listReports(workspace.id),
    listLinks(workspace.id),
    listTargets(workspace.id),
    listTags(workspace.id),
  ]);
  const hosts = new Map(targets.map((target) => [target.id, target.host]));
  const verified = targets.filter((target) => target.verifiedAt).map((target) => ({ id: target.id, host: target.host }));
  const editable = canEdit(workspace);
  const limit = planFor(workspace.plan).reportSchedules;
  const token = param(raw.ok) === "link" ? param(raw.token) : undefined;
  const working = reports.some((report) => report.status === "queued" || report.status === "running");
  return (
    <>
      {working ? <AutoRefresh /> : null}
      <PageTitle title="Report emails" icon={PAGE_ICON.reports}>
        Email reports to clients on a schedule, keep PDFs, and share live reports by link. Build and preview a report on the <Link href="/app/report" className="sl-link">Live report</Link> page.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {token ? <NewLink token={token} /> : null}

      <section id="schedules" className="mb-12">
        <SectionTitle icon={CalendarClock}>Emailed on a schedule</SectionTitle>
        {schedules.length ? (
          <ul className="space-y-3">
            {schedules.map((schedule) => (
              <li key={schedule.id} className={`flex flex-col gap-4 p-5 lg:flex-row lg:items-center ${panelClass}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-fg-1">{schedule.name}</p>
                  <p className="mt-1 text-sm text-fg-3">
                    {REPORT_KIND_LABEL[schedule.kind]}, {scopeText(schedule, hosts)}. {describeSchedule(schedule)}.
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-fg-4">
                    <Mail size={14} aria-hidden="true" />
                    {schedule.recipients.join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-fg-4">{schedule.nextRunAt ? `Next: ${formatRun(schedule.nextRunAt, schedule.timeZone)}` : "No more runs"}{schedule.lastRunAt ? `. Last sent ${timeAgo(schedule.lastRunAt)}` : ""}</p>
                </div>
                {editable ? (
                  <div className="flex gap-2">
                    <form action={sendScheduleNow}>
                      <input type="hidden" name="scheduleId" value={schedule.id} />
                      <button type="submit" className={buttonClass("shade")}><Send aria-hidden="true" />Send now</button>
                    </form>
                    <form action={deleteReportSchedule}>
                      <input type="hidden" name="scheduleId" value={schedule.id} />
                      <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Remove</button>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={`p-5 text-fg-3 ${panelClass}`}>No report schedules yet. Each one emails a PDF and a link to the live report.</p>
        )}
        {editable && limit > schedules.length ? (
          <div className="mt-6">
            <h3 className="mb-3 font-bold text-fg-1">New schedule</h3>
            <p className="mb-4 max-w-2xl text-sm text-fg-3">{REPORT_KIND_LABEL.executive}: {REPORT_KIND_TEXT.executive} {REPORT_KIND_LABEL.technical}: {REPORT_KIND_TEXT.technical}</p>
            <ScheduleForm targets={verified} tags={tags} />
          </div>
        ) : null}
        {editable && !limit ? (
          <div className="mt-6">
            <Notice kind="lamp">Emailed reports come with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
          </div>
        ) : null}
        {editable && limit && limit <= schedules.length ? <p className="mt-4 text-sm text-fg-4">Your plan keeps up to {limit} report schedules.</p> : null}
      </section>

      <section id="pdfs" className="mb-12">
        <SectionTitle icon={FileText}>PDF reports</SectionTitle>
        {reports.length ? (
          <ul className={rowsClass}>
            {reports.map((report) => (
              <li key={report.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                <span className={STATUS_CHIP[report.status].className}>{STATUS_CHIP[report.status].label}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-fg-1">{report.title}</span>
                  <span className="block text-sm text-fg-4">
                    {report.recipients.length ? `Emailed to ${report.recipients.join(", ")}` : "Not emailed"}
                    {report.error ? `. ${report.error}` : ""}
                  </span>
                </span>
                <span className="text-sm text-fg-4 sm:w-28 sm:text-right">{timeAgo(report.createdAt)}</span>
                {report.status === "done" ? (
                  <a href={`/app/reports/${report.id}/pdf`} className={buttonClass("ghost")}>
                    <Download aria-hidden="true" />
                    PDF, {Math.max(1, Math.round(report.size / KB))} KB
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No PDFs yet" icon={FileText}>
            <p>Open the <Link href="/app/report" className="sl-link">Live report</Link> and press Make PDF.</p>
          </Empty>
        )}
      </section>

      <section id="links">
        <SectionTitle icon={Link2}>Share links</SectionTitle>
        {links.length ? (
          <ul className={rowsClass}>
            {links.map((link) => (
              <li key={link.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-fg-1">{link.label || scopeText(link, hosts)}</span>
                  <span className="block text-sm text-fg-4">{REPORT_KIND_LABEL[link.kind]}, {scopeText(link, hosts)}. Made {timeAgo(link.createdAt)}, ends {link.expiresAt.toLocaleDateString("en-US", { dateStyle: "medium" })}.</span>
                </span>
                {editable ? (
                  <form action={revokeLink}>
                    <input type="hidden" name="linkId" value={link.id} />
                    <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Turn off</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={`p-5 text-fg-3 ${panelClass}`}>No live share links. Make one from the <Link href="/app/report" className="sl-link">Live report</Link> page.</p>
        )}
      </section>
    </>
  );
}
