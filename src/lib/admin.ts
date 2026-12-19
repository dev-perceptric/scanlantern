// Staff-only reads for /admin: the guard, numbers across every workspace, search, and system health.
import { notFound, redirect } from "next/navigation";
import { getSession, type User } from "./auth";
import { sql } from "./db";
import { PLAN_IDS, PLANS, type PlanId } from "./plans";

/** Search and lists never return more than this many rows. */
export const ADMIN_ROWS = 100;
const MAX_QUERY = 120;
const FILESCAN_TIMEOUT_MS = 3000;
const WORKER_LATE_MINUTES = 3;
const MS_PER_MINUTE = 60_000;

/**
 * Lets staff in and sends everyone else a 404, so /admin looks like it isn't there.
 * Staff must have two-step login on: without it they go to Settings to turn it on first.
 */
export async function requireAdmin(): Promise<User> {
  const session = await getSession();
  if (!session || session.pending2fa || !session.user.isAdmin) notFound();
  if (!session.user.totpEnabled) redirect(`/app/settings?${new URLSearchParams({ error: "Turn on two-step login to open the admin panel." }).toString()}`);
  return session.user;
}

export const ABUSE_STATUSES = ["open", "paused", "closed"] as const;
export type AbuseStatus = (typeof ABUSE_STATUSES)[number];
export const isAbuseStatus = (value: string): value is AbuseStatus => ABUSE_STATUSES.some((status) => status === value);
export const ABUSE_LABEL: Readonly<Record<AbuseStatus, string>> = { open: "Open", paused: "Target paused", closed: "Closed" };

export const stripeLink = (customerId: string): string => `https://dashboard.stripe.com/customers/${encodeURIComponent(customerId)}`;

export const isPlanId = (value: string): value is PlanId => PLAN_IDS.some((id) => id === value);

/** Trims a search box value to something safe to put in an ilike pattern. */
export function searchPattern(query: string): string {
  // Matches one ilike wildcard (% or _) or a backslash, to escape it: "50%_off" becomes "50\\%\\_off"; "acme" has nothing to match.
  // Try it: https://regex101.com/?regex=%5B%5C%5C%25_%5D&testString=50%25_off
  const escaped = query.trim().slice(0, MAX_QUERY).replace(/[\\%_]/g, (char) => `\\${char}`);
  return `%${escaped}%`;
}

// ---------- Overview ----------

export interface PlanCount {
  readonly plan: PlanId;
  readonly workspaces: number;
  readonly paying: number;
  readonly monthly: number;
}

export interface Overview {
  readonly signups7: number;
  readonly signups30: number;
  readonly users: number;
  readonly workspaces: number;
  readonly paying: number;
  readonly suspended: number;
  readonly scansToday: number;
  readonly failedToday: number;
  readonly running: number;
  readonly queued: number;
  readonly openAbuse: number;
  readonly plans: readonly PlanCount[];
}

export async function overview(): Promise<Overview> {
  const [counts] = await sql`
    select
      (select count(*) from users where created_at > now() - interval '7 days')::int as signups7,
      (select count(*) from users where created_at > now() - interval '30 days')::int as signups30,
      (select count(*) from users)::int as users,
      (select count(*) from workspaces)::int as workspaces,
      (select count(*) from workspaces where billing_status in ('active','trialing','past_due'))::int as paying,
      (select count(*) from workspaces where suspended_at is not null)::int as suspended,
      (select count(*) from scans where created_at >= date_trunc('day', now()))::int as scans_today,
      (select count(*) from scans where status = 'failed' and created_at >= date_trunc('day', now()))::int as failed_today,
      (select count(*) from scans where status = 'running')::int as running,
      (select count(*) from scans where status = 'queued')::int as queued,
      (select count(*) from abuse_reports where status = 'open')::int as open_abuse`;
  const rows = await sql`
    select plan, count(*)::int as workspaces,
      count(*) filter (where billing_status in ('active','trialing','past_due') and plan_override is null)::int as paying
    from workspaces where parent_id is null group by plan`;
  const plans = PLAN_IDS.map((plan): PlanCount => {
    const row = rows.find((item) => item.plan === plan);
    const paying = Number(row?.paying ?? 0);
    return { plan, workspaces: Number(row?.workspaces ?? 0), paying, monthly: paying * PLANS[plan].priceMonthly };
  });
  return {
    signups7: counts.signups7,
    signups30: counts.signups30,
    users: counts.users,
    workspaces: counts.workspaces,
    paying: counts.paying,
    suspended: counts.suspended,
    scansToday: counts.scans_today,
    failedToday: counts.failed_today,
    running: counts.running,
    queued: counts.queued,
    openAbuse: counts.open_abuse,
    plans,
  };
}

// ---------- Workspaces ----------

export interface AdminWorkspace {
  readonly id: string;
  readonly name: string;
  readonly plan: string;
  readonly planOverride: string | null;
  readonly billingStatus: string | null;
  readonly stripeCustomerId: string | null;
  readonly suspendedAt: Date | null;
  readonly suspendedReason: string | null;
  readonly parentName: string | null;
  readonly owner: string | null;
  readonly targets: number;
  readonly members: number;
  readonly lastScanAt: Date | null;
  readonly createdAt: Date;
}

const toAdminWorkspace = (row: Record<string, unknown>): AdminWorkspace => ({
  id: String(row.id),
  name: String(row.name),
  plan: String(row.plan),
  planOverride: row.plan_override ? String(row.plan_override) : null,
  billingStatus: row.billing_status ? String(row.billing_status) : null,
  stripeCustomerId: row.stripe_customer_id ? String(row.stripe_customer_id) : null,
  suspendedAt: row.suspended_at instanceof Date ? row.suspended_at : null,
  suspendedReason: row.suspended_reason ? String(row.suspended_reason) : null,
  parentName: row.parent_name ? String(row.parent_name) : null,
  owner: row.owner ? String(row.owner) : null,
  targets: Number(row.targets ?? 0),
  members: Number(row.members ?? 0),
  lastScanAt: row.last_scan_at instanceof Date ? row.last_scan_at : null,
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
});

const WORKSPACE_COLUMNS = sql`
  w.id, w.name, w.plan, w.plan_override, w.billing_status, w.stripe_customer_id, w.suspended_at, w.suspended_reason, w.created_at,
  p.name as parent_name,
  (select u.email from memberships m join users u on u.id = m.user_id where m.workspace_id = w.id and m.role = 'owner' order by m.created_at limit 1) as owner,
  (select count(*) from targets t where t.workspace_id = w.id)::int as targets,
  (select count(*) from memberships m where m.workspace_id = w.id)::int as members,
  (select max(s.created_at) from scans s where s.workspace_id = w.id) as last_scan_at`;

/** Workspaces whose name, or any member's email, contains the query. Newest first, at most ADMIN_ROWS. */
export async function searchWorkspaces(query: string, filter: "all" | "suspended" | "paying"): Promise<readonly AdminWorkspace[]> {
  const pattern = searchPattern(query);
  const rows = await sql`
    select ${WORKSPACE_COLUMNS}
    from workspaces w left join workspaces p on p.id = w.parent_id
    where (${query.trim() === ""} or w.name ilike ${pattern} or exists (
        select 1 from memberships m join users u on u.id = m.user_id where m.workspace_id = w.id and u.email ilike ${pattern}))
      and (${filter !== "suspended"} or w.suspended_at is not null)
      and (${filter !== "paying"} or w.billing_status in ('active','trialing','past_due'))
    order by w.created_at desc limit ${ADMIN_ROWS}`;
  return rows.map(toAdminWorkspace);
}

export async function adminWorkspace(id: string): Promise<AdminWorkspace | undefined> {
  const [row] = await sql`select ${WORKSPACE_COLUMNS} from workspaces w left join workspaces p on p.id = w.parent_id where w.id = ${id}`;
  return row ? toAdminWorkspace(row) : undefined;
}

export interface AdminMember {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly totp: boolean;
  readonly createdAt: Date;
}

export async function workspaceMembers(workspaceId: string): Promise<readonly AdminMember[]> {
  const rows = await sql`
    select u.id, u.email, u.name, m.role, u.totp_enabled, u.created_at
    from memberships m join users u on u.id = m.user_id where m.workspace_id = ${workspaceId} order by m.created_at`;
  return rows.map((row) => ({ userId: String(row.id), email: String(row.email), name: String(row.name), role: String(row.role), totp: Boolean(row.totp_enabled), createdAt: row.created_at }));
}

export interface AdminTarget {
  readonly id: string;
  readonly host: string;
  readonly verified: boolean;
  readonly schedule: string;
  readonly pausedAt: Date | null;
  readonly pausedReason: string | null;
  readonly openFindings: number;
}

export async function workspaceTargets(workspaceId: string): Promise<readonly AdminTarget[]> {
  const rows = await sql`
    select t.id, t.host, t.verified_at, t.schedule, t.paused_at, t.paused_reason,
      (select count(*) from findings f where f.target_id = t.id and f.status = 'open')::int as open_findings
    from targets t where t.workspace_id = ${workspaceId} order by t.host limit ${ADMIN_ROWS}`;
  return rows.map((row) => ({
    id: String(row.id),
    host: String(row.host),
    verified: Boolean(row.verified_at),
    schedule: String(row.schedule),
    pausedAt: row.paused_at ?? null,
    pausedReason: row.paused_reason ? String(row.paused_reason) : null,
    openFindings: Number(row.open_findings),
  }));
}

export interface Usage {
  readonly label: string;
  readonly used: number;
  readonly limit: number;
}

/** What the workspace uses against its plan's limits. */
export async function workspaceUsage(workspaceId: string, plan: PlanId): Promise<readonly Usage[]> {
  const limits = PLANS[plan];
  const [row] = await sql`
    select
      (select count(*) from targets where workspace_id = ${workspaceId} and agent_id is null)::int as targets,
      (select count(*) from memberships where workspace_id = ${workspaceId})::int as seats,
      (select count(*) from workspaces where parent_id = ${workspaceId})::int as clients,
      (select count(*) from file_scans where workspace_id = ${workspaceId} and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc')::int as files`;
  return [
    { label: "Targets", used: row.targets, limit: limits.maxTargets },
    { label: "Seats", used: row.seats, limit: limits.seats },
    { label: "Client workspaces", used: row.clients, limit: limits.clients },
    { label: "File scans this month", used: row.files, limit: limits.fileScans },
  ];
}

export interface AuditRow {
  readonly id: string;
  readonly action: string;
  readonly who: string | null;
  readonly detail: Readonly<Record<string, unknown>>;
  readonly ip: string | null;
  readonly at: Date;
}

export async function auditFor(workspaceId: string, limit: number = ADMIN_ROWS): Promise<readonly AuditRow[]> {
  const rows = await sql`
    select a.id, a.action, u.email, a.detail, a.ip, a.created_at
    from audit_log a left join users u on u.id = a.user_id
    where a.workspace_id = ${workspaceId} order by a.created_at desc limit ${limit}`;
  return rows.map((row) => ({ id: String(row.id), action: String(row.action), who: row.email ? String(row.email) : null, detail: row.detail ?? {}, ip: row.ip ? String(row.ip) : null, at: row.created_at }));
}

/** Every staff action, across all workspaces. */
export async function staffAudit(limit: number = ADMIN_ROWS): Promise<readonly (AuditRow & { readonly workspace: string | null; readonly workspaceId: string | null })[]> {
  const rows = await sql`
    select a.id, a.action, u.email, a.detail, a.ip, a.created_at, w.name as workspace, a.workspace_id
    from audit_log a left join users u on u.id = a.user_id left join workspaces w on w.id = a.workspace_id
    where a.action like 'admin.%' order by a.created_at desc limit ${limit}`;
  return rows.map((row) => ({
    id: String(row.id), action: String(row.action), who: row.email ? String(row.email) : null, detail: row.detail ?? {}, ip: row.ip ? String(row.ip) : null, at: row.created_at,
    workspace: row.workspace ? String(row.workspace) : null, workspaceId: row.workspace_id ? String(row.workspace_id) : null,
  }));
}

// ---------- Scans ----------

export interface AdminScan {
  readonly id: string;
  readonly status: string;
  readonly host: string;
  readonly workspaceId: string;
  readonly workspace: string;
  readonly trigger: string;
  readonly error: string | null;
  /** The step running now, or the last one that ran. */
  readonly step: string | null;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly heartbeatAt: Date | null;
}

export const SCAN_FILTERS = ["active", "failed", "all"] as const;
export type ScanFilter = (typeof SCAN_FILTERS)[number];
export const isScanFilter = (value: string): value is ScanFilter => SCAN_FILTERS.some((filter) => filter === value);

const toAdminScan = (row: Record<string, unknown>): AdminScan => ({
  id: String(row.id),
  status: String(row.status),
  host: String(row.host),
  workspaceId: String(row.workspace_id),
  workspace: String(row.workspace),
  trigger: String(row.trigger),
  error: row.error ? String(row.error) : null,
  step: row.step ? String(row.step) : null,
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
  startedAt: row.started_at instanceof Date ? row.started_at : null,
  heartbeatAt: row.heartbeat_at instanceof Date ? row.heartbeat_at : null,
});

const SCAN_COLUMNS = sql`
  s.id, s.status, t.host, s.workspace_id, w.name as workspace, s.trigger, s.error, s.created_at, s.started_at, s.heartbeat_at,
  (select step->>'scanner' from jsonb_array_elements(s.steps) as step
    where step->>'status' in ('running','done','failed') order by (step->>'status' = 'running') desc limit 1) as step`;

/** Scans across every workspace. "active" is queued and running, oldest first; the rest are newest first. */
export async function adminScans(filter: ScanFilter, workspaceId?: string): Promise<readonly AdminScan[]> {
  const rows = await sql`
    select ${SCAN_COLUMNS}
    from scans s join targets t on t.id = s.target_id join workspaces w on w.id = s.workspace_id
    where (${filter !== "active"} or s.status in ('queued','running'))
      and (${filter !== "failed"} or s.status = 'failed')
      and (${!workspaceId} or s.workspace_id = ${workspaceId ?? null})
    order by case when ${filter === "active"} then s.created_at end asc, s.created_at desc
    limit ${ADMIN_ROWS}`;
  return rows.map(toAdminScan);
}

// ---------- Abuse ----------

export interface AbuseReport {
  readonly id: string;
  readonly host: string;
  readonly reporter: string;
  readonly notes: string;
  readonly status: AbuseStatus;
  readonly receivedAt: Date;
  readonly targetId: string | null;
  readonly workspaceId: string | null;
  readonly workspace: string | null;
  readonly targetPaused: boolean;
}

export async function abuseReports(status: AbuseStatus | "all"): Promise<readonly AbuseReport[]> {
  const rows = await sql`
    select a.id, a.host, a.reporter, a.notes, a.status, a.received_at, a.target_id, t.workspace_id, w.name as workspace, t.paused_at
    from abuse_reports a left join targets t on t.id = a.target_id left join workspaces w on w.id = t.workspace_id
    where ${status === "all"} or a.status = ${status}
    order by a.received_at desc limit ${ADMIN_ROWS}`;
  return rows.map((row) => ({
    id: String(row.id),
    host: String(row.host),
    reporter: String(row.reporter),
    notes: String(row.notes),
    status: isAbuseStatus(String(row.status)) ? (row.status as AbuseStatus) : "open", // narrowed by isAbuseStatus
    receivedAt: row.received_at,
    targetId: row.target_id ? String(row.target_id) : null,
    workspaceId: row.workspace_id ? String(row.workspace_id) : null,
    workspace: row.workspace ? String(row.workspace) : null,
    targetPaused: Boolean(row.paused_at),
  }));
}

/** The target an abuse report most likely means: the newest live target with that exact host. */
export async function targetForHost(host: string): Promise<string | null> {
  const [row] = await sql`select id from targets where host = ${host} order by created_at desc limit 1`;
  return row ? String(row.id) : null;
}

// ---------- System ----------

export interface SystemStatus {
  readonly workerAt: Date | null;
  readonly workerLate: boolean;
  readonly lanes: number | null;
  readonly disk: { readonly used: number; readonly total: number } | null;
  /** The OpenVAS NVT feed date, or null when the worker couldn't read it. */
  readonly openvasFeed: Date | null;
  readonly clamav: string | null;
  readonly yaraRules: number | null;
  readonly scansPaused: boolean;
  readonly queued: number;
  readonly oldestQueued: Date | null;
}

/** "202412180705" (year, month, day, hour, minute in UTC) as a date. */
export function feedDate(version: string | null | undefined): Date | null {
  // Twelve digits, YYYYMMDDhhmm: matches "202412180705", rejects "2024-12-18" and "20241218".
  // Try it: https://regex101.com/?regex=%5E(%5Cd%7B4%7D)(%5Cd%7B2%7D)(%5Cd%7B2%7D)(%5Cd%7B2%7D)(%5Cd%7B2%7D)%24&testString=202412180705
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(version ?? "");
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function fileScanner(): Promise<{ readonly clamav: string | null; readonly yaraRules: number | null }> {
  const base = process.env.FILESCAN_URL ?? "http://filescan:8080";
  try {
    const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(FILESCAN_TIMEOUT_MS), cache: "no-store" });
    const body: unknown = await response.json();
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {}; // checked to be an object
    return { clamav: typeof record.clamav === "string" ? record.clamav : null, yaraRules: typeof record.yara_rules === "number" ? record.yara_rules : null };
  } catch {
    return { clamav: null, yaraRules: null };
  }
}

export async function systemStatus(): Promise<SystemStatus> {
  const [settings] = await sql`
    select
      (select value from app_settings where key = 'worker_status') as worker,
      (select value from app_settings where key = 'scans_paused') as paused,
      (select count(*) from scans where status = 'queued')::int as queued,
      (select min(created_at) from scans where status = 'queued') as oldest`;
  const worker: Record<string, unknown> = settings.worker && typeof settings.worker === "object" ? settings.worker : {};
  const workerAt = typeof worker.at === "string" ? new Date(worker.at) : null;
  const diskValue = worker.disk && typeof worker.disk === "object" ? (worker.disk as Record<string, unknown>) : null; // checked to be an object
  const disk = diskValue && typeof diskValue.used === "number" && typeof diskValue.total === "number" ? { used: diskValue.used, total: diskValue.total } : null;
  const files = await fileScanner();
  return {
    workerAt,
    workerLate: !workerAt || Date.now() - workerAt.getTime() > WORKER_LATE_MINUTES * MS_PER_MINUTE,
    lanes: typeof worker.lanes === "number" ? worker.lanes : null,
    disk,
    openvasFeed: feedDate(typeof worker.openvasFeed === "string" ? worker.openvasFeed : null),
    clamav: files.clamav,
    yaraRules: files.yaraRules,
    scansPaused: settings.paused === true,
    queued: settings.queued,
    oldestQueued: settings.oldest ?? null,
  };
}
