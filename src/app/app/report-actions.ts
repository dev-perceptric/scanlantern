"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, canEdit, rateLimit, requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { looksLikeId } from "@/lib/queries";
import {
  MAX_BRAND_NAME,
  MAX_FOOTER,
  MAX_LOGO_BYTES,
  MAX_RECIPIENTS,
  createLink,
  isReportKind,
  isReportSchedule,
  logoType,
  parseColor,
  parseRecipients,
  queueReport,
  reportTitle,
  scheduledTitle,
  type ReportScope,
} from "@/lib/reports";
import { parseTags } from "@/lib/risk";
import { checkRule, isTimeZone } from "@/lib/schedule";

const REPORTS = "/app/reports";
const SETTINGS = "/app/settings";
const MAX_LABEL = 80;
const WEEK_DAYS = 7;
const DEFAULT_LINK_DAYS = 30;
const QUARTER_DAYS = 90;
const LINK_DAY_CHOICES = [WEEK_DAYS, DEFAULT_LINK_DAYS, QUARTER_DAYS] as const;
/** Manual "send now" and "make PDF" clicks allowed per workspace each hour. */
const SENDS_PER_HOUR = 20;
const HOUR_SECONDS = 3600;

function fail(path: string, error: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ error }).toString()}`);
}

async function editor(path: string): Promise<{ readonly userId: string; readonly workspaceId: string; readonly workspaceName: string; readonly plan: string }> {
  const { user, workspace } = await requireWorkspace();
  if (!canEdit(workspace)) fail(path, "Your role can only view this workspace.");
  return { userId: user.id, workspaceId: workspace.id, workspaceName: workspace.name, plan: workspace.plan };
}

const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

/** What a report covers, from the kind, target and tag fields. The target must be the workspace's own. */
async function scopeFrom(form: FormData, workspaceId: string, path: string): Promise<{ readonly scope: ReportScope; readonly subject: string }> {
  const kind = text(form, "kind");
  if (!isReportKind(kind)) fail(path, "Pick the kind of report.");
  const targetId = text(form, "target");
  const [tag] = parseTags(text(form, "tag"));
  if (!looksLikeId(targetId)) return { scope: { kind, targetId: null, tag: tag ?? null }, subject: tag ? `Tagged ${tag}` : "" };
  const [target] = await sql`select host from targets where id = ${targetId} and workspace_id = ${workspaceId}`;
  if (!target) fail(path, "Pick one of your targets.");
  return { scope: { kind, targetId, tag: null }, subject: String(target.host) };
}

// ---------- Branding ----------

/** Saves the name, color, logo and footer used on reports and report emails. White-label plans only. */
export async function saveBranding(form: FormData): Promise<void> {
  const path = `${SETTINGS}#branding`;
  const { userId, workspaceId, plan } = await editor(SETTINGS);
  if (!planFor(plan).whiteLabel) fail(SETTINGS, "Your own branding comes with the MSP plan.");
  const name = text(form, "brandName").slice(0, MAX_BRAND_NAME);
  const footer = text(form, "brandFooter").slice(0, MAX_FOOTER);
  const colorInput = text(form, "brandColor");
  const color = colorInput ? parseColor(colorInput) : null;
  if (colorInput && !color) fail(SETTINGS, "Pick a color like #1f6feb.");
  const hideUs = form.get("hideUs") === "yes";
  const file = form.get("logo");
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (upload && upload.size > MAX_LOGO_BYTES) fail(SETTINGS, "Keep the logo under 256 KB.");
  const bytes = upload ? new Uint8Array(await upload.arrayBuffer()) : null;
  const type = bytes ? logoType(bytes) : null;
  if (bytes && !type) fail(SETTINGS, "Upload the logo as a PNG, JPEG or WebP file.");
  const removeLogo = form.get("removeLogo") === "yes";
  await sql`
    update workspaces set brand_name = ${name || null}, brand_color = ${color}, brand_footer = ${footer || null}, brand_hide_us = ${hideUs}
    where id = ${workspaceId}`;
  if (bytes && type) await sql`update workspaces set brand_logo = ${Buffer.from(bytes)}, brand_logo_type = ${type} where id = ${workspaceId}`;
  if (removeLogo && !bytes) await sql`update workspaces set brand_logo = null, brand_logo_type = null where id = ${workspaceId}`;
  await audit(workspaceId, userId, "branding.save", { logo: Boolean(bytes), hideUs });
  revalidatePath(SETTINGS);
  redirect(`${SETTINGS}?ok=branding${path.slice(SETTINGS.length)}`);
}

// ---------- Share links ----------

/** Makes a link that shows a live report without a login. The token is shown once, on the next page. */
export async function createShareLink(form: FormData): Promise<void> {
  const { userId, workspaceId, workspaceName } = await editor(REPORTS);
  const { scope, subject } = await scopeFrom(form, workspaceId, "/app/report");
  const days = LINK_DAY_CHOICES.find((choice) => String(choice) === text(form, "days")) ?? DEFAULT_LINK_DAYS;
  const label = text(form, "label").slice(0, MAX_LABEL) || subject || workspaceName;
  const token = await createLink(workspaceId, scope, label, userId, days);
  await audit(workspaceId, userId, "report.link", { kind: scope.kind, days });
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?${new URLSearchParams({ ok: "link", token }).toString()}#links`);
}

export async function revokeLink(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editor(REPORTS);
  const linkId = text(form, "linkId");
  await sql`delete from report_links where id = ${linkId} and workspace_id = ${workspaceId}`;
  await audit(workspaceId, userId, "report.link.revoke", {});
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?ok=revoked#links`);
}

// ---------- PDFs ----------

/** Asks the worker for a PDF of the report as it stands now. */
export async function makePdf(form: FormData): Promise<void> {
  const { userId, workspaceId, workspaceName } = await editor("/app/report");
  const { scope, subject } = await scopeFrom(form, workspaceId, "/app/report");
  if (!(await rateLimit(`report:${workspaceId}`, SENDS_PER_HOUR, HOUR_SECONDS))) fail("/app/report", "That's a lot of reports in one hour. Try again later.");
  await queueReport({ workspaceId, scope, title: reportTitle(scope.kind, subject || workspaceName), recipients: [], scheduleId: null, userId });
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?ok=queued#pdfs`);
}

// ---------- Schedules ----------

/** Adds a report that is emailed on a repeat, as a PDF with a link to the live report. */
export async function saveReportSchedule(form: FormData): Promise<void> {
  const path = `${REPORTS}#new-schedule`;
  const { userId, workspaceId, workspaceName, plan } = await editor(REPORTS);
  const limit = planFor(plan).reportSchedules;
  if (!limit) fail(REPORTS, "Emailed reports come with paid plans. See Billing to upgrade.");
  const [{ count }] = await sql`select count(*)::int as count from report_schedules where workspace_id = ${workspaceId}`;
  if (Number(count) >= limit) fail(REPORTS, `Your plan keeps up to ${limit} report schedules. Remove one or upgrade.`);
  const { scope, subject } = await scopeFrom(form, workspaceId, REPORTS);
  const { emails, bad } = parseRecipients(text(form, "recipients"));
  if (bad.length) fail(REPORTS, `These don't look like email addresses: ${bad.slice(0, MAX_RECIPIENTS).join(", ")}`);
  if (!emails.length) fail(REPORTS, "Add at least one email address.");
  if (emails.length > MAX_RECIPIENTS) fail(REPORTS, `Send to at most ${MAX_RECIPIENTS} people per schedule.`);
  const schedule = text(form, "schedule");
  if (!isReportSchedule(schedule)) fail(REPORTS, "Pick how often to send it.");
  const timeZone = text(form, "timeZone");
  const start = `${text(form, "startDate")}T${text(form, "startTime").slice(0, "HH:MM".length)}`;
  const rule = { schedule, start, timeZone: isTimeZone(timeZone) ? timeZone : "UTC" };
  const check = checkRule(rule);
  if (!check.ok) fail(REPORTS, check.error);
  const name = text(form, "name").slice(0, MAX_LABEL) || subject || workspaceName;
  await sql`
    insert into report_schedules (workspace_id, name, kind, target_id, tag, recipients, schedule, start, time_zone, next_run_at, created_by)
    values (${workspaceId}, ${name}, ${scope.kind}, ${scope.targetId}, ${scope.tag}, ${[...emails]}, ${schedule}, ${start}, ${rule.timeZone}, ${check.next}, ${userId})`;
  await audit(workspaceId, userId, "report.schedule.create", { kind: scope.kind, schedule, recipients: emails.length });
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?ok=scheduled${path.slice(REPORTS.length)}`);
}

export async function deleteReportSchedule(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editor(REPORTS);
  const id = text(form, "scheduleId");
  if (looksLikeId(id)) await sql`delete from report_schedules where id = ${id} and workspace_id = ${workspaceId}`;
  await audit(workspaceId, userId, "report.schedule.delete", {});
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?ok=unscheduled`);
}

/** Sends a scheduled report right away, without moving its next run. */
export async function sendScheduleNow(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editor(REPORTS);
  const id = text(form, "scheduleId");
  if (!looksLikeId(id)) redirect(REPORTS);
  const [row] = await sql`select * from report_schedules where id = ${id} and workspace_id = ${workspaceId}`;
  if (!row) redirect(REPORTS);
  if (!(await rateLimit(`report:${workspaceId}`, SENDS_PER_HOUR, HOUR_SECONDS))) fail(REPORTS, "That's a lot of reports in one hour. Try again later.");
  const kind = String(row.kind);
  const scope: ReportScope = { kind: isReportKind(kind) ? kind : "executive", targetId: row.target_id ? String(row.target_id) : null, tag: row.tag ? String(row.tag) : null };
  const recipients = Array.isArray(row.recipients) ? row.recipients.map(String) : [];
  await queueReport({ workspaceId, scope, title: scheduledTitle(String(row.name), scope.kind), recipients, scheduleId: id, userId });
  await audit(workspaceId, userId, "report.schedule.send", { scheduleId: id });
  revalidatePath(REPORTS);
  redirect(`${REPORTS}?ok=sending#pdfs`);
}
