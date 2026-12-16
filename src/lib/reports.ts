import { randomToken, sha256 } from "./crypto";
import { sql } from "./db";
import { appUrl } from "./email";
import { SEVERITIES, type Severity } from "./findings";
import { planFor, type Schedule } from "./plans";
import { acceptedReasons, listFindings, listSubdomains, listTargets, type FindingRow, type SubdomainRow, type TargetRow } from "./queries";
import { rootDomain } from "./net";
import { gradeFor, type Grade } from "./grade";

export const REPORT_KINDS = ["executive", "technical"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (value: string): value is ReportKind => REPORT_KINDS.some((kind) => kind === value);

export const REPORT_KIND_LABEL: Readonly<Record<ReportKind, string>> = { executive: "Executive summary", technical: "Technical report" };
export const REPORT_KIND_TEXT: Readonly<Record<ReportKind, string>> = {
  executive: "One page for owners and clients: the grade, what changed, and the top risks.",
  technical: "Every open problem with the steps to fix it, for the people doing the work.",
};

/** The repeats a report schedule can use. */
export const REPORT_SCHEDULES = ["weekly", "monthly", "quarterly"] as const satisfies readonly Schedule[];
export const isReportSchedule = (value: string): value is (typeof REPORT_SCHEDULES)[number] => REPORT_SCHEDULES.some((item) => item === value);

/** What a report covers: everything, one target, or one tag. */
export interface ReportScope {
  readonly kind: ReportKind;
  readonly targetId: string | null;
  readonly tag: string | null;
}

// ---------- Branding ----------

export const MAX_LOGO_BYTES = 262_144;
export const MAX_BRAND_NAME = 80;
export const MAX_FOOTER = 300;
export const DEFAULT_COLOR = "#ffc857";

export type LogoType = "image/png" | "image/jpeg" | "image/webp";

export interface Brand {
  /** The name at the top of reports: the workspace's own brand name, or the workspace name. */
  readonly company: string;
  readonly color: string;
  /** A data: URL, so the report and its PDF need no second request. */
  readonly logo: string | null;
  readonly footer: string;
  /** Leave out every mention of ScanLantern. */
  readonly hideUs: boolean;
  /** Whether the plan allows the custom fields above. */
  readonly whiteLabel: boolean;
}

const HEX = "0123456789abcdef";
const SHORT_HEX = 4;
const LONG_HEX = 7;

/** "#abc" or "#aabbcc" in any case, as lower-case "#aabbcc". Anything else is null. */
export function parseColor(input: string): string | null {
  const text = input.trim().toLowerCase();
  const digits = text.slice(1);
  if (!text.startsWith("#") || ![SHORT_HEX, LONG_HEX].includes(text.length) || ![...digits].every((char) => HEX.includes(char))) return null;
  return text.length === LONG_HEX ? text : `#${[...digits].map((char) => char + char).join("")}`;
}

/** File signatures, as hex. */
const PNG_MAGIC = [...Buffer.from("89504e470d0a1a0a", "hex")];
const JPEG_MAGIC = [...Buffer.from("ffd8ff", "hex")];
const RIFF = "RIFF";
const WEBP = "WEBP";
const WEBP_AT = 8;

const startsWith = (bytes: Uint8Array, magic: readonly number[], at = 0): boolean => magic.every((byte, index) => bytes[at + index] === byte);
const ascii = (text: string): readonly number[] => [...text].map((char) => char.charCodeAt(0));

/** The image type from the file's first bytes. SVG is never allowed, since it can carry scripts. */
export function logoType(bytes: Uint8Array): LogoType | null {
  if (startsWith(bytes, PNG_MAGIC)) return "image/png";
  if (startsWith(bytes, JPEG_MAGIC)) return "image/jpeg";
  if (startsWith(bytes, ascii(RIFF)) && startsWith(bytes, ascii(WEBP), WEBP_AT)) return "image/webp";
  return null;
}

/** The workspace's branding. Plans without white-label get the plain ScanLantern look. A client workspace uses its MSP's branding for anything it hasn't set. */
export async function brandFor(workspaceId: string): Promise<Brand> {
  const [row] = await sql`
    select w.name, w.plan,
      coalesce(w.brand_name, p.brand_name) as brand_name, coalesce(w.brand_color, p.brand_color) as brand_color,
      case when w.brand_logo is not null then w.brand_logo else p.brand_logo end as brand_logo,
      case when w.brand_logo is not null then w.brand_logo_type else p.brand_logo_type end as brand_logo_type,
      coalesce(w.brand_footer, p.brand_footer) as brand_footer, w.brand_hide_us or coalesce(p.brand_hide_us, false) as brand_hide_us
    from workspaces w left join workspaces p on p.id = w.parent_id where w.id = ${workspaceId}`;
  const workspaceName = String(row?.name ?? "");
  const whiteLabel = planFor(String(row?.plan ?? "free")).whiteLabel;
  if (!row || !whiteLabel) return { company: workspaceName, color: DEFAULT_COLOR, logo: null, footer: "", hideUs: false, whiteLabel };
  const logo = row.brand_logo instanceof Uint8Array && row.brand_logo_type ? `data:${String(row.brand_logo_type)};base64,${Buffer.from(row.brand_logo).toString("base64")}` : null;
  return {
    company: row.brand_name ? String(row.brand_name) : workspaceName,
    color: parseColor(String(row.brand_color ?? "")) ?? DEFAULT_COLOR,
    logo,
    footer: row.brand_footer ? String(row.brand_footer) : "",
    hideUs: Boolean(row.brand_hide_us),
    whiteLabel,
  };
}

// ---------- Recipients ----------

export const MAX_RECIPIENTS = 10;
const MAX_EMAIL = 254;
const SEPARATORS = [",", ";", "\n", "\r", "\t", " "] as const;

const looksLikeEmail = (text: string): boolean => {
  const parts = text.split("@");
  const [local, domain, extra] = parts;
  return extra === undefined && Boolean(local) && Boolean(domain) && domain.includes(".") && !domain.startsWith(".") && !domain.endsWith(".") && text.length <= MAX_EMAIL && ![..."<>()[]\\\"'"].some((char) => text.includes(char));
};

/** Email addresses from a list split by commas, spaces or lines. Bad ones come back in `bad`. */
export function parseRecipients(input: string): { readonly emails: readonly string[]; readonly bad: readonly string[] } {
  const words = SEPARATORS.reduce<readonly string[]>((acc, mark) => acc.flatMap((word) => word.split(mark)), [input])
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
  const unique = [...new Set(words)];
  return { emails: unique.filter(looksLikeEmail), bad: unique.filter((word) => !looksLikeEmail(word)) };
}

// ---------- Share links ----------

export const LINK_DAYS = 30;
const DAY_MS = 86_400_000;

export interface ReportLink extends ReportScope {
  readonly id: string;
  readonly workspaceId: string;
  readonly label: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

const toScope = (row: Record<string, unknown>): ReportScope => ({
  kind: isReportKind(String(row.kind)) ? (String(row.kind) as ReportKind) : "executive", // checked on the line itself
  targetId: row.target_id ? String(row.target_id) : null,
  tag: row.tag ? String(row.tag) : null,
});

const toLink = (row: Record<string, unknown>): ReportLink => ({
  ...toScope(row),
  id: String(row.id),
  workspaceId: String(row.workspace_id),
  label: String(row.label ?? ""),
  expiresAt: row.expires_at instanceof Date ? row.expires_at : new Date(0),
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(0),
});

/** Makes a share link and returns its token. Only the token's hash is stored, so the link can't be shown again. */
export async function createLink(workspaceId: string, scope: ReportScope, label: string, userId: string | null, days: number = LINK_DAYS): Promise<string> {
  const token = randomToken();
  await sql`
    insert into report_links (id, workspace_id, kind, target_id, tag, label, expires_at, created_by)
    values (${sha256(token)}, ${workspaceId}, ${scope.kind}, ${scope.targetId}, ${scope.tag}, ${label}, ${new Date(Date.now() + days * DAY_MS)}, ${userId})`;
  return token;
}

export const linkUrl = (token: string): string => appUrl(`/r/${token}`);

/** The live link for a token, or undefined when it is unknown or has ended. */
export async function findLink(token: string): Promise<ReportLink | undefined> {
  if (!token || token.length > MAX_EMAIL) return undefined;
  const [row] = await sql`select * from report_links where id = ${sha256(token)} and expires_at > now()`;
  return row ? toLink(row) : undefined;
}

export async function listLinks(workspaceId: string): Promise<readonly ReportLink[]> {
  return (await sql`select * from report_links where workspace_id = ${workspaceId} and expires_at > now() order by created_at desc`).map(toLink);
}

// ---------- Report contents ----------

const TREND_DAYS = 30;
export const TOP_RISKS = 5;

export interface ReportData {
  readonly scope: ReportScope;
  /** Who the report is about, like "example.com", "Tagged client: acme" or the workspace name. */
  readonly subject: string;
  readonly grade: Grade;
  readonly targets: readonly TargetRow[];
  readonly open: readonly FindingRow[];
  readonly accepted: readonly FindingRow[];
  readonly reasons: ReadonlyMap<string, string>;
  readonly subdomains: readonly SubdomainRow[];
  readonly topRisks: readonly FindingRow[];
  /** Problems first found, and problems fixed, in the last 30 days. */
  readonly found: number;
  readonly fixed: number;
  readonly trendDays: number;
  readonly madeAt: Date;
}

const severityRank = (severity: Severity): number => SEVERITIES.indexOf(severity);

/** The problems to fix first: known exploited, then worst severity, then highest exploit odds. */
export const topRisks = (findings: readonly FindingRow[], count: number = TOP_RISKS): readonly FindingRow[] =>
  [...findings]
    .sort((a, b) => Number(b.kev) - Number(a.kev) || severityRank(a.severity) - severityRank(b.severity) || (b.epss ?? 0) - (a.epss ?? 0))
    .slice(0, count);

const hasTag = (tags: readonly string[], tag: string): boolean => tags.some((item) => item.toLowerCase() === tag.toLowerCase());

export async function reportData(workspaceId: string, workspaceName: string, scope: ReportScope): Promise<ReportData> {
  const filter = { targetId: scope.targetId ?? undefined, tag: scope.tag ?? undefined };
  const since = new Date(Date.now() - TREND_DAYS * DAY_MS);
  const [allTargets, open, accepted, reasons, recent] = await Promise.all([
    listTargets(workspaceId),
    listFindings(workspaceId, { ...filter, status: "open" }),
    listFindings(workspaceId, { ...filter, status: "accepted" }),
    acceptedReasons(workspaceId),
    listFindings(workspaceId, filter),
  ]);
  const findingTargets = new Set([...open, ...accepted].map((finding) => finding.targetId));
  const targets = allTargets.filter(
    (target) => target.verifiedAt && (!scope.targetId || target.id === scope.targetId) && (!scope.tag || hasTag(target.tags, scope.tag) || findingTargets.has(target.id)),
  );
  const mains = scope.kind === "technical" ? targets.filter((target) => rootDomain(target.host) === target.host) : [];
  const subdomains = (await Promise.all(mains.map((target) => listSubdomains(workspaceId, target.id)))).flat().filter((item) => item.addresses.length);
  const tagged = scope.tag ? `Tagged ${scope.tag}` : workspaceName;
  const subject = scope.targetId ? (targets[0]?.host ?? workspaceName) : tagged;
  return {
    scope,
    subject,
    grade: gradeFor(open.map((finding) => finding.severity)),
    targets,
    open,
    accepted,
    reasons,
    subdomains,
    topRisks: topRisks(open),
    found: recent.filter((finding) => finding.firstSeenAt >= since).length,
    fixed: recent.filter((finding) => finding.status === "fixed" && finding.fixedAt && finding.fixedAt >= since).length,
    trendDays: TREND_DAYS,
    madeAt: new Date(),
  };
}

/** A short title for a PDF, like "Executive summary for example.com, Dec 16, 2026". */
export function reportTitle(kind: ReportKind, subject: string, when: Date = new Date()): string {
  return `${REPORT_KIND_LABEL[kind]} for ${subject}, ${when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

/** A title for a scheduled report, led by the schedule's name: "Acme monthly: Executive summary, Dec 16, 2026". */
export function scheduledTitle(name: string, kind: ReportKind, when: Date = new Date()): string {
  return `${name}: ${REPORT_KIND_LABEL[kind]}, ${when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

// ---------- PDF reports ----------

export type ReportStatus = "queued" | "running" | "done" | "failed";

export interface ReportRow extends ReportScope {
  readonly id: string;
  readonly scheduleId: string | null;
  readonly title: string;
  readonly recipients: readonly string[];
  readonly status: ReportStatus;
  readonly error: string | null;
  readonly size: number;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
}

const STATUSES: readonly ReportStatus[] = ["queued", "running", "done", "failed"];

const toReport = (row: Record<string, unknown>): ReportRow => ({
  ...toScope(row),
  id: String(row.id),
  scheduleId: row.schedule_id ? String(row.schedule_id) : null,
  title: String(row.title),
  recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [],
  status: STATUSES.find((status) => status === row.status) ?? "failed",
  error: row.error ? String(row.error) : null,
  size: Number(row.size ?? 0),
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(0),
  finishedAt: row.finished_at instanceof Date ? row.finished_at : null,
});

const REPORT_LIST_LIMIT = 50;

export async function listReports(workspaceId: string): Promise<readonly ReportRow[]> {
  const rows = await sql`
    select id, schedule_id, kind, target_id, tag, title, recipients, status, error, coalesce(octet_length(pdf), 0) as size, created_at, finished_at
    from reports where workspace_id = ${workspaceId} order by created_at desc limit ${REPORT_LIST_LIMIT}`;
  return rows.map(toReport);
}

/** Asks the worker for a PDF. Recipients, if any, get it by email. */
export async function queueReport(input: { readonly workspaceId: string; readonly scope: ReportScope; readonly title: string; readonly recipients: readonly string[]; readonly scheduleId: string | null; readonly userId: string | null }): Promise<string> {
  const [row] = await sql`
    insert into reports (workspace_id, schedule_id, kind, target_id, tag, title, recipients, requested_by)
    values (${input.workspaceId}, ${input.scheduleId}, ${input.scope.kind}, ${input.scope.targetId}, ${input.scope.tag}, ${input.title}, ${[...input.recipients]}, ${input.userId})
    returning id`;
  return String(row.id);
}

// ---------- Report schedules ----------

export interface ReportSchedule extends ReportScope {
  readonly id: string;
  readonly name: string;
  readonly recipients: readonly string[];
  readonly schedule: (typeof REPORT_SCHEDULES)[number];
  readonly start: string;
  readonly timeZone: string;
  readonly nextRunAt: Date | null;
  readonly lastRunAt: Date | null;
}

const toSchedule = (row: Record<string, unknown>): ReportSchedule => ({
  ...toScope(row),
  id: String(row.id),
  name: String(row.name),
  recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [],
  schedule: REPORT_SCHEDULES.find((item) => item === row.schedule) ?? "monthly",
  start: String(row.start),
  timeZone: String(row.time_zone),
  nextRunAt: row.next_run_at instanceof Date ? row.next_run_at : null,
  lastRunAt: row.last_run_at instanceof Date ? row.last_run_at : null,
});

export async function listReportSchedules(workspaceId: string): Promise<readonly ReportSchedule[]> {
  return (await sql`select * from report_schedules where workspace_id = ${workspaceId} order by created_at`).map(toSchedule);
}

const FILE_NAME_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A safe ASCII file name for a report PDF, like "Executive-summary-for-example-com-Dec-16-2026.pdf". */
export function pdfFileName(title: string): string {
  const name = [...title]
    .map((char) => (FILE_NAME_CHARS.includes(char.toLowerCase()) ? char : "-"))
    .join("")
    .split("-")
    .filter(Boolean)
    .join("-");
  return `${name || "report"}.pdf`;
}
