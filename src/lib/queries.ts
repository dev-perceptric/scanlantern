import { sql } from "./db";
import { isSeverity, isStatus, type FindingStatus, type Fix, type Severity } from "./findings";
import { gradeFor, type Grade } from "./grade";
import { isSchedule, type Schedule } from "./plans";
import type { ScanStep } from "./scans";

export interface TargetRow {
  readonly id: string;
  readonly host: string;
  readonly verifyToken: string;
  readonly verifiedAt: Date | null;
  readonly verifyMethod: string | null;
  readonly verifyLapsed: boolean;
  readonly schedule: Schedule;
  readonly nextRunAt: Date | null;
  readonly createdAt: Date;
  readonly lastScanAt: Date | null;
  readonly openSeverities: readonly Severity[];
  readonly grade: Grade;
}

export interface FindingRow {
  readonly id: string;
  readonly targetId: string;
  readonly host: string;
  readonly fingerprint: string;
  readonly scanner: string;
  readonly severity: Severity;
  readonly title: string;
  readonly summary: string;
  readonly fix: Fix;
  readonly evidence: string;
  readonly refs: readonly string[];
  readonly status: FindingStatus;
  readonly reopened: boolean;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  readonly fixedAt: Date | null;
}

export interface ScanRow {
  readonly id: string;
  readonly targetId: string;
  readonly host: string;
  readonly trigger: string;
  readonly status: string;
  readonly steps: readonly ScanStep[];
  readonly error: string | null;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly finishedAt: Date | null;
}

export interface FindingEvent {
  readonly kind: string;
  readonly fromStatus: string | null;
  readonly toStatus: string | null;
  readonly note: string | null;
  readonly who: string | null;
  readonly createdAt: Date;
}

type Row = Readonly<Record<string, unknown>>;

const asDate = (value: unknown): Date | null => (value instanceof Date ? value : null);
const asSeverities = (value: unknown): Severity[] => (Array.isArray(value) ? value.filter((item): item is Severity => typeof item === "string" && isSeverity(item)) : []);

function toTarget(row: Row): TargetRow {
  const openSeverities = asSeverities(row.open_severities);
  const schedule = String(row.schedule);
  return {
    id: String(row.id),
    host: String(row.host),
    verifyToken: String(row.verify_token),
    verifiedAt: asDate(row.verified_at),
    verifyMethod: row.verify_method ? String(row.verify_method) : null,
    verifyLapsed: Boolean(row.verify_lapsed),
    schedule: isSchedule(schedule) ? schedule : "off",
    nextRunAt: asDate(row.next_run_at),
    createdAt: asDate(row.created_at) ?? new Date(),
    lastScanAt: asDate(row.last_scan_at),
    openSeverities,
    grade: gradeFor(openSeverities),
  };
}

/** The stored fix, with steps always an array even if the JSON is missing or partial. */
function toFix(value: unknown): Fix {
  const fix = (value ?? {}) as Partial<Fix>; // jsonb written by the worker from the Fix type
  return { ...fix, steps: Array.isArray(fix.steps) ? fix.steps.map(String) : [] };
}

function toFinding(row: Row): FindingRow {
  const severity = String(row.severity);
  const status = String(row.status);
  return {
    id: String(row.id),
    targetId: String(row.target_id),
    host: String(row.host),
    fingerprint: String(row.fingerprint),
    scanner: String(row.scanner),
    severity: isSeverity(severity) ? severity : "info",
    title: String(row.title),
    summary: String(row.summary),
    fix: toFix(row.fix),
    evidence: String(row.evidence),
    refs: Array.isArray(row.refs) ? row.refs.map(String) : [],
    status: isStatus(status) ? status : "open",
    reopened: Boolean(row.reopened),
    firstSeenAt: asDate(row.first_seen_at) ?? new Date(),
    lastSeenAt: asDate(row.last_seen_at) ?? new Date(),
    fixedAt: asDate(row.fixed_at),
  };
}

function toScan(row: Row): ScanRow {
  return {
    id: String(row.id),
    targetId: String(row.target_id),
    host: String(row.host),
    trigger: String(row.trigger),
    status: String(row.status),
    steps: Array.isArray(row.steps) ? (row.steps as ScanStep[]) : [], // written by the worker from the ScanStep type
    error: row.error ? String(row.error) : null,
    createdAt: asDate(row.created_at) ?? new Date(),
    startedAt: asDate(row.started_at),
    finishedAt: asDate(row.finished_at),
  };
}

const TARGET_COLUMNS = sql`
  t.*,
  (select max(s.finished_at) from scans s where s.target_id = t.id and s.status = 'done') as last_scan_at,
  coalesce((select array_agg(f.severity) from findings f where f.target_id = t.id and f.status = 'open'), '{}') as open_severities`;

export async function listTargets(workspaceId: string): Promise<readonly TargetRow[]> {
  const rows = await sql`select ${TARGET_COLUMNS} from targets t where t.workspace_id = ${workspaceId} order by t.host`;
  return rows.map(toTarget);
}

export async function getTarget(workspaceId: string, id: string): Promise<TargetRow | undefined> {
  const [row] = await sql`select ${TARGET_COLUMNS} from targets t where t.workspace_id = ${workspaceId} and t.id = ${id}`;
  return row ? toTarget(row) : undefined;
}

export interface FindingFilter {
  readonly status?: FindingStatus;
  readonly severity?: Severity;
  readonly targetId?: string;
}

export async function listFindings(workspaceId: string, filter: FindingFilter = {}): Promise<readonly FindingRow[]> {
  const rows = await sql`
    select f.*, t.host from findings f join targets t on t.id = f.target_id
    where f.workspace_id = ${workspaceId}
      ${filter.status ? sql`and f.status = ${filter.status}` : sql``}
      ${filter.severity ? sql`and f.severity = ${filter.severity}` : sql``}
      ${filter.targetId ? sql`and f.target_id = ${filter.targetId}` : sql``}
    order by case f.severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end, f.last_seen_at desc`;
  return rows.map(toFinding);
}

export async function getFinding(workspaceId: string, id: string): Promise<FindingRow | undefined> {
  const [row] = await sql`select f.*, t.host from findings f join targets t on t.id = f.target_id where f.workspace_id = ${workspaceId} and f.id = ${id}`;
  return row ? toFinding(row) : undefined;
}

export async function findingEvents(findingId: string): Promise<readonly FindingEvent[]> {
  const rows = await sql`
    select e.kind, e.from_status, e.to_status, e.note, e.created_at, u.email as who
    from finding_events e left join users u on u.id = e.user_id
    where e.finding_id = ${findingId} order by e.created_at desc`;
  return rows.map((row) => ({
    kind: String(row.kind),
    fromStatus: row.from_status,
    toStatus: row.to_status,
    note: row.note,
    who: row.who,
    createdAt: row.created_at,
  }));
}

const DEFAULT_SCAN_LIMIT = 20;

export async function listScans(workspaceId: string, targetId?: string, limit = DEFAULT_SCAN_LIMIT): Promise<readonly ScanRow[]> {
  const rows = await sql`
    select s.*, t.host from scans s join targets t on t.id = s.target_id
    where s.workspace_id = ${workspaceId} ${targetId ? sql`and s.target_id = ${targetId}` : sql``}
    order by s.created_at desc limit ${limit}`;
  return rows.map(toScan);
}

export async function getScan(workspaceId: string, id: string): Promise<ScanRow | undefined> {
  const [row] = await sql`select s.*, t.host from scans s join targets t on t.id = s.target_id where s.workspace_id = ${workspaceId} and s.id = ${id}`;
  return row ? toScan(row) : undefined;
}

export async function scanFindingCounts(scanId: string): Promise<{ readonly seen: number; readonly isNew: number }> {
  const [row] = await sql`
    select count(*)::int as seen, count(*) filter (where first_seen_scan_id = ${scanId})::int as is_new
    from findings where last_seen_scan_id = ${scanId}`;
  return { seen: row.seen, isNew: row.is_new };
}

const UUID_LENGTH = 36;
const UUID_PARTS = 5;
/** Route ids come from the URL; anything that isn't shaped like a uuid would make Postgres throw. */
export const looksLikeId = (value: string): boolean => value.length === UUID_LENGTH && value.split("-").length === UUID_PARTS;
