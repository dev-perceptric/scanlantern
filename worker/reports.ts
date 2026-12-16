// Makes PDF reports with headless Chromium and emails the scheduled ones.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../src/lib/crypto";
import { sql } from "../src/lib/db";
import { appUrl, sendMessage, type EmailBrand } from "../src/lib/email";
import { planFor } from "../src/lib/plans";
import {
  LINK_DAYS,
  REPORT_KIND_LABEL,
  brandFor,
  createLink,
  isReportKind,
  isReportSchedule,
  linkUrl,
  pdfFileName,
  queueReport,
  scheduledTitle,
  type ReportScope,
} from "../src/lib/reports";
import { nextRun } from "../src/lib/schedule";
import { run } from "./tools";

const CHROMIUM = process.env.CHROMIUM_PATH ?? "chromium";
const RENDER_TIMEOUT_MS = 90_000;
/** How long Chromium lets the page load fonts and settle before printing, in its own virtual time. */
const SETTLE_MS = "15000";
const MAX_PDF_BYTES = 15_000_000;
const MAX_ERROR = 300;
const OK = 200;
const PDF_MAGIC = "%PDF-";

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

/** Where the worker reaches the web app. Inside Docker that's the web container, not the public address. */
const renderBase = (): string => process.env.REPORT_RENDER_URL ?? appUrl("");

/** Prints a page to PDF with headless Chromium. */
export async function renderPdf(url: string): Promise<Buffer> {
  const page = await fetch(url, { redirect: "manual" });
  if (page.status !== OK) throw new Error(`The report page answered ${page.status}.`);
  const dir = await mkdtemp(join(tmpdir(), "report-"));
  try {
    const file = join(dir, "report.pdf");
    const result = await run(
      CHROMIUM,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-proxy-server",
        "--hide-scrollbars",
        `--user-data-dir=${join(dir, "profile")}`,
        "--no-pdf-header-footer",
        "--run-all-compositor-stages-before-draw",
        `--virtual-time-budget=${SETTLE_MS}`,
        `--print-to-pdf=${file}`,
        url,
      ],
      RENDER_TIMEOUT_MS,
    );
    const pdf = await readFile(file).catch(() => null);
    if (!pdf || pdf.subarray(0, PDF_MAGIC.length).toString("latin1") !== PDF_MAGIC) throw new Error(`Chromium made no PDF (exit ${result.code}). ${result.stderr.slice(-MAX_ERROR)}`);
    if (pdf.length > MAX_PDF_BYTES) throw new Error("The PDF came out too big.");
    return pdf;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const scopeOf = (row: Record<string, unknown>): ReportScope => {
  const kind = String(row.kind);
  return { kind: isReportKind(kind) ? kind : "executive", targetId: row.target_id ? String(row.target_id) : null, tag: row.tag ? String(row.tag) : null };
};

/** Queues a report for each schedule that is due, and moves the schedule to its next run. Schedules past the plan's limit are skipped. */
export async function queueDueSchedules(now: Date = new Date()): Promise<number> {
  const due = await sql`
    select * from (
      select s.*, w.plan, row_number() over (partition by s.workspace_id order by s.created_at) as place
      from report_schedules s join workspaces w on w.id = s.workspace_id
    ) ranked
    where next_run_at <= ${now}`;
  const queued = await Promise.all(
    due.map(async (row) => {
      const schedule = String(row.schedule);
      const next = isReportSchedule(schedule) ? nextRun({ schedule, start: String(row.start), timeZone: String(row.time_zone) }, now) : null;
      // Only one worker wins this update: after it, next_run_at is in the future, so it no longer matches.
      const [moved] = await sql`update report_schedules set next_run_at = ${next} where id = ${row.id} and next_run_at <= ${now} returning id`;
      if (!moved || Number(row.place) > planFor(String(row.plan)).reportSchedules) return false;
      const scope = scopeOf(row);
      await queueReport({ workspaceId: String(row.workspace_id), scope, title: scheduledTitle(String(row.name), scope.kind, now), recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [], scheduleId: String(row.id), userId: null });
      await sql`update report_schedules set last_run_at = ${now} where id = ${row.id}`;
      return true;
    }),
  );
  return queued.filter(Boolean).length;
}

interface ClaimedReport {
  readonly id: string;
  readonly workspaceId: string;
  readonly scope: ReportScope;
  readonly title: string;
  readonly recipients: readonly string[];
}

async function emailReport(report: ClaimedReport, pdf: Buffer, token: string): Promise<readonly string[]> {
  const { recipients, scope, title } = report;
  if (!recipients.length) return [];
  const brand = await brandFor(report.workspaceId);
  const emailBrand: EmailBrand | undefined = brand.whiteLabel ? { name: brand.company, color: brand.color, hideUs: brand.hideUs } : undefined;
  const sent = await Promise.all(
    recipients.map((to) =>
      sendMessage({
        to,
        subject: title,
        heading: `${brand.company}: ${REPORT_KIND_LABEL[scope.kind].toLowerCase()}`,
        lines: [`Your latest security report is attached as a PDF: ${title}.`, "The button below opens the live version, which updates after each scan."],
        action: { label: "Open the live report", url: linkUrl(token) },
        footnote: `The link works for ${LINK_DAYS} days. You get this email because ${brand.company} added you to this report.`,
        brand: emailBrand,
        attachments: [{ filename: pdfFileName(title), content: pdf.toString("base64") }],
      }),
    ),
  );
  return recipients.filter((_, index) => !sent[index]);
}

async function makeReport(report: ClaimedReport): Promise<void> {
  const token = await createLink(report.workspaceId, report.scope, report.title, null, LINK_DAYS);
  await sql`update reports set link_id = ${sha256(token)} where id = ${report.id}`;
  const pdf = await renderPdf(`${renderBase()}/r/${token}?print=1`);
  await sql`update reports set pdf = ${pdf}, status = 'done', finished_at = now() where id = ${report.id}`;
  const unsent = await emailReport(report, pdf, token);
  if (unsent.length) await sql`update reports set error = ${`Email didn't go out to ${unsent.join(", ")}.`} where id = ${report.id}`;
  log(`report ${report.id} made (${pdf.length} bytes)${unsent.length ? `, ${unsent.length} emails not sent` : ""}`);
}

/** Takes the oldest waiting report. Reports stuck in "running" are failed so the queue keeps moving. */
async function claimReport(): Promise<ClaimedReport | undefined> {
  await sql`update reports set status = 'failed', error = 'Took too long to make.', finished_at = now() where status = 'running' and started_at < now() - interval '10 minutes'`;
  const [row] = await sql`
    update reports set status = 'running', started_at = now()
    where id = (select id from reports where status = 'queued' order by created_at limit 1 for update skip locked)
    returning id, workspace_id, kind, target_id, tag, title, recipients`;
  if (!row) return undefined;
  return { id: String(row.id), workspaceId: String(row.workspace_id), scope: scopeOf(row), title: String(row.title), recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [] };
}

/** One pass: queue due schedules, then make one report. True when it made one, so the lane goes again at once. */
export async function reportTick(): Promise<boolean> {
  await queueDueSchedules();
  const report = await claimReport();
  if (!report) return false;
  await makeReport(report).catch(async (error: unknown) => {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR);
    log(`report ${report.id} failed: ${message}`);
    await sql`update reports set status = 'failed', error = ${message}, finished_at = now() where id = ${report.id}`;
  });
  return true;
}
