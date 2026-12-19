import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarClock, CalendarX, CircleDashed, Clock, Crosshair, Download, FileText, Link2, Mail, MoreHorizontal, Plus, Repeat, Send, Tag, Trash2 } from "lucide-react";
import { Cell, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ScheduleFields } from "@/components/app/ScheduleFields";
import { Empty, Field, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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
      <p className="text-sm text-fg-4">{REPORT_KIND_LABEL.executive}: {REPORT_KIND_TEXT.executive} {REPORT_KIND_LABEL.technical}: {REPORT_KIND_TEXT.technical}</p>
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Save schedule
      </button>
    </form>
  );
}

const SCHEDULE_COLUMNS: readonly Column[] = [
  { label: "Name", icon: Tag },
  { label: "Report", icon: FileText, width: "130px" },
  { label: "Covers", icon: Crosshair },
  { label: "Repeats", icon: Repeat },
  { label: "Next", icon: CalendarClock, width: "180px" },
  { label: "Last sent", icon: Clock, width: "110px" },
];
const SCHEDULE_ACTIONS: Column = { label: "Actions", icon: MoreHorizontal, align: "right", width: "220px" };

const PDF_COLUMNS: readonly Column[] = [
  { label: "Status", icon: CircleDashed, width: "110px" },
  { label: "Report", icon: FileText },
  { label: "Emailed to", icon: Mail },
  { label: "Made", icon: Clock, width: "110px" },
  { label: "Download", icon: Download, align: "right", width: "150px" },
];

const LINK_COLUMNS: readonly Column[] = [
  { label: "Link", icon: Link2 },
  { label: "Report", icon: FileText, width: "130px" },
  { label: "Covers", icon: Crosshair },
  { label: "Made", icon: Clock, width: "110px" },
  { label: "Ends", icon: CalendarX, width: "130px" },
];
const LINK_ACTIONS: Column = { label: "Actions", icon: MoreHorizontal, align: "right", width: "130px" };

const mediumDate = (date: Date): string => date.toLocaleDateString("en-US", { dateStyle: "medium" });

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
        Email reports to clients on a schedule, keep PDFs and share links. Preview one on the <Link href="/app/report" className="sl-link">Live report</Link> page.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {token ? <NewLink token={token} /> : null}

      <Section id="schedules" icon={CalendarClock} title="Emailed on a schedule" meta={limit ? `${schedules.length} of ${limit}` : undefined}>
        <Sheet
          columns={editable ? [...SCHEDULE_COLUMNS, SCHEDULE_ACTIONS] : SCHEDULE_COLUMNS}
          label="Report schedules"
          minWidth={editable ? "1080px" : "860px"}
          empty={schedules.length ? undefined : "No report schedules yet. Each one emails a PDF and a link to the live report."}
        >
          {schedules.map((schedule) => (
            <tr key={schedule.id}>
              <TitleCell icon={Send} sub={schedule.recipients.join(", ")}>
                {schedule.name}
              </TitleCell>
              <Cell>{REPORT_KIND_LABEL[schedule.kind]}</Cell>
              <Cell>{scopeText(schedule, hosts)}</Cell>
              <Cell>{describeSchedule(schedule)}</Cell>
              <Cell muted>{schedule.nextRunAt ? formatRun(schedule.nextRunAt, schedule.timeZone) : "No more runs"}</Cell>
              <Cell muted>{schedule.lastRunAt ? timeAgo(schedule.lastRunAt) : "Never"}</Cell>
              {editable ? (
                <Cell align="right">
                  <span className="inline-flex flex-wrap justify-end gap-1.5">
                    <form action={sendScheduleNow}>
                      <input type="hidden" name="scheduleId" value={schedule.id} />
                      <button type="submit" className={buttonClass("shade")}><Send aria-hidden="true" />Send now</button>
                    </form>
                    <form action={deleteReportSchedule}>
                      <input type="hidden" name="scheduleId" value={schedule.id} />
                      <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Remove</button>
                    </form>
                  </span>
                </Cell>
              ) : null}
            </tr>
          ))}
        </Sheet>
      </Section>

      {editable && limit > schedules.length ? (
        <div className="mt-8">
          <Section icon={Plus} title="New schedule">
            <ScheduleForm targets={verified} tags={tags} />
          </Section>
        </div>
      ) : null}
      {editable && !limit ? (
        <div className="mt-8">
          <Notice kind="lamp">Emailed reports come with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
        </div>
      ) : null}

      <div className="mt-8">
        <Section id="pdfs" icon={FileText} title="PDF reports">
          {reports.length ? (
            <Sheet columns={PDF_COLUMNS} label="PDF reports" minWidth="820px">
              {reports.map((report) => (
                <tr key={report.id}>
                  <Cell>
                    <span className={STATUS_CHIP[report.status].className}>{STATUS_CHIP[report.status].label}</span>
                  </Cell>
                  <TitleCell icon={FileText}>
                    {report.title}
                    {report.error ? <span className="block text-xs font-normal text-critical">{report.error}</span> : null}
                  </TitleCell>
                  <Cell muted>{report.recipients.length ? report.recipients.join(", ") : "Not emailed"}</Cell>
                  <Cell muted>{timeAgo(report.createdAt)}</Cell>
                  <Cell align="right">
                    {report.status === "done" ? (
                      <a href={`/app/reports/${report.id}/pdf`} className={buttonClass("ghost")}>
                        <Download aria-hidden="true" />
                        PDF, {Math.max(1, Math.round(report.size / KB))} KB
                      </a>
                    ) : null}
                  </Cell>
                </tr>
              ))}
            </Sheet>
          ) : (
            <Empty title="No PDFs yet" icon={FileText}>
              <p>Open the <Link href="/app/report" className="sl-link">Live report</Link> and press Make PDF.</p>
            </Empty>
          )}
        </Section>
      </div>

      <div className="mt-8">
        <Section id="links" icon={Link2} title="Share links">
          <Sheet
            columns={editable ? [...LINK_COLUMNS, LINK_ACTIONS] : LINK_COLUMNS}
            label="Share links"
            minWidth="820px"
            empty={links.length ? undefined : <>No live share links. Make one from the <Link href="/app/report" className="sl-link">Live report</Link> page.</>}
          >
            {links.map((link) => (
              <tr key={link.id}>
                <TitleCell icon={Link2}>{link.label || scopeText(link, hosts)}</TitleCell>
                <Cell>{REPORT_KIND_LABEL[link.kind]}</Cell>
                <Cell>{scopeText(link, hosts)}</Cell>
                <Cell muted>{timeAgo(link.createdAt)}</Cell>
                <Cell muted>{mediumDate(link.expiresAt)}</Cell>
                {editable ? (
                  <Cell align="right">
                    <form action={revokeLink}>
                      <input type="hidden" name="linkId" value={link.id} />
                      <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Turn off</button>
                    </form>
                  </Cell>
                ) : null}
              </tr>
            ))}
          </Sheet>
        </Section>
      </div>
    </>
  );
}
