import { ONLINE_SECONDS } from "./agent";
import { isApiKind, type ApiSetup } from "./api";
import { decrypt, encrypt } from "./crypto";
import { sql } from "./db";
import { isLoginMethod, type LoginHeader, type LoginSetup, type LoginSummary } from "./login";
import { isSeverity, isStatus, type FindingStatus, type Fix, type Severity } from "./findings";
import { gradeFor, type Grade } from "./grade";
import { allTags } from "./risk";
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
  readonly scheduleStart: string | null;
  readonly scheduleTz: string | null;
  /** Scans the schedule runs, or null for all. */
  readonly scheduleChecks: readonly string[] | null;
  readonly nextRunAt: Date | null;
  readonly createdAt: Date;
  readonly lastScanAt: Date | null;
  readonly openSeverities: readonly Severity[];
  readonly grade: Grade;
  /** True when an API is set up for the API scan. */
  readonly hasApi: boolean;
  /** Set when this target is a private network that an internal agent scans. */
  readonly agentId: string | null;
  readonly agentName: string | null;
  readonly tags: readonly string[];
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
  /** The finding's own tags. */
  readonly ownTags: readonly string[];
  /** Its own tags plus its target's. */
  readonly tags: readonly string[];
  readonly cves: readonly string[];
  readonly cvssScore: number | null;
  readonly cvssVector: string | null;
  /** Chance (0 to 1) of an attack in the next 30 days, from EPSS. */
  readonly epss: number | null;
  readonly epssPercentile: number | null;
  /** On the CISA Known Exploited Vulnerabilities list. */
  readonly kev: boolean;
  /** The severity the scanner gave, before any rule. */
  readonly scannerSeverity: Severity;
  readonly ruleId: string | null;
}

export interface ScanRow {
  readonly id: string;
  readonly targetId: string;
  readonly host: string;
  readonly trigger: string;
  readonly status: string;
  readonly steps: readonly ScanStep[];
  /** Scans picked for this run, or null for all. */
  readonly checks: readonly string[] | null;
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
const asStrings = (value: unknown): readonly string[] => (Array.isArray(value) ? value.map(String) : []);
/** numeric columns come back as strings from postgres. */
const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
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
    scheduleStart: row.schedule_start ? String(row.schedule_start) : null,
    scheduleTz: row.schedule_tz ? String(row.schedule_tz) : null,
    scheduleChecks: Array.isArray(row.schedule_checks) ? row.schedule_checks.map(String) : null,
    nextRunAt: asDate(row.next_run_at),
    createdAt: asDate(row.created_at) ?? new Date(),
    lastScanAt: asDate(row.last_scan_at),
    openSeverities,
    grade: gradeFor(openSeverities),
    hasApi: Boolean(row.has_api),
    agentId: row.agent_id ? String(row.agent_id) : null,
    agentName: row.agent_name ? String(row.agent_name) : null,
    tags: asStrings(row.tags),
  };
}

/** The stored fix, with steps always an array even if the JSON is missing or partial. */
function toFix(value: unknown): Fix {
  const fix = (value ?? {}) as Partial<Fix>; // jsonb written by the worker from the Fix type
  return { ...fix, steps: Array.isArray(fix.steps) ? fix.steps.map(String) : [] };
}

function toFinding(row: Row): FindingRow {
  const severity = String(row.severity);
  const scannerSeverity = String(row.scanner_severity);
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
    ownTags: asStrings(row.tags),
    tags: allTags(asStrings(row.target_tags), asStrings(row.tags)),
    cves: asStrings(row.cves),
    cvssScore: asNumber(row.cvss_score),
    cvssVector: row.cvss_vector ? String(row.cvss_vector) : null,
    epss: asNumber(row.epss),
    epssPercentile: asNumber(row.epss_percentile),
    kev: Boolean(row.kev),
    scannerSeverity: isSeverity(scannerSeverity) ? scannerSeverity : "info",
    ruleId: row.rule_id ? String(row.rule_id) : null,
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
    checks: Array.isArray(row.checks) ? row.checks.map(String) : null,
    error: row.error ? String(row.error) : null,
    createdAt: asDate(row.created_at) ?? new Date(),
    startedAt: asDate(row.started_at),
    finishedAt: asDate(row.finished_at),
  };
}

const TARGET_COLUMNS = sql`
  t.*,
  (select max(s.finished_at) from scans s where s.target_id = t.id and s.status = 'done') as last_scan_at,
  coalesce((select array_agg(f.severity) from findings f where f.target_id = t.id and f.status = 'open'), '{}') as open_severities,
  exists (select 1 from target_apis a where a.target_id = t.id) as has_api,
  (select ag.name from agents ag where ag.id = t.agent_id) as agent_name`;

export async function listTargets(workspaceId: string): Promise<readonly TargetRow[]> {
  const rows = await sql`select ${TARGET_COLUMNS} from targets t where t.workspace_id = ${workspaceId} order by t.host`;
  return rows.map(toTarget);
}

export async function getTarget(workspaceId: string, id: string): Promise<TargetRow | undefined> {
  const [row] = await sql`select ${TARGET_COLUMNS} from targets t where t.workspace_id = ${workspaceId} and t.id = ${id}`;
  return row ? toTarget(row) : undefined;
}

/** The API set up on a target, or undefined. */
export async function getTargetApi(targetId: string): Promise<ApiSetup | undefined> {
  const [row] = await sql`select kind, definition_url, definition_file, base_url from target_apis where target_id = ${targetId}`;
  const kind = String(row?.kind ?? "");
  if (!row || !isApiKind(kind)) return undefined;
  return {
    kind,
    definitionUrl: row.definition_url ? String(row.definition_url) : null,
    definitionFile: row.definition_file ? String(row.definition_file) : null,
    baseUrl: String(row.base_url),
  };
}

interface LoginSecret {
  readonly headers: readonly LoginHeader[];
  readonly password: string;
}

function summaryOf(row: Row): LoginSummary | undefined {
  const method = String(row.method);
  if (!isLoginMethod(method)) return undefined;
  return {
    method,
    headerNames: Array.isArray(row.header_names) ? row.header_names.map(String) : [],
    loginUrl: row.login_url ? String(row.login_url) : null,
    userField: String(row.user_field ?? ""),
    passField: String(row.pass_field ?? ""),
    username: String(row.username ?? ""),
    loggedInText: String(row.logged_in_text ?? ""),
  };
}

/** How scans log in to a target, without any secret. For the target page. */
export async function getLoginSummary(targetId: string): Promise<LoginSummary | undefined> {
  const [row] = await sql`select method, header_names, login_url, user_field, pass_field, username, logged_in_text from target_logins where target_id = ${targetId}`;
  return row ? summaryOf(row) : undefined;
}

/** How scans log in to a target, with its secrets decrypted. Only for the worker and the save action. */
export async function getTargetLogin(targetId: string): Promise<LoginSetup | undefined> {
  const [row] = await sql`select * from target_logins where target_id = ${targetId}`;
  const summary = row ? summaryOf(row) : undefined;
  if (!row || !summary) return undefined;
  const secret = JSON.parse(decrypt(String(row.secret))) as LoginSecret; // written by saveLogin from this same shape
  return {
    method: summary.method,
    loginUrl: summary.loginUrl,
    userField: summary.userField,
    passField: summary.passField,
    username: summary.username,
    loggedInText: summary.loggedInText,
    headers: secret.headers,
    password: secret.password,
  };
}

/** Saves a checked login. Header values and the password are stored encrypted. */
export async function saveLogin(targetId: string, login: LoginSetup, userId: string): Promise<void> {
  const secret: LoginSecret = { headers: login.headers, password: login.password };
  await sql`
    insert into target_logins (target_id, method, header_names, login_url, user_field, pass_field, username, logged_in_text, secret, updated_by)
    values (${targetId}, ${login.method}, ${login.headers.map((header) => header.name)}::text[], ${login.loginUrl}, ${login.userField}, ${login.passField},
            ${login.username}, ${login.loggedInText}, ${encrypt(JSON.stringify(secret))}, ${userId})
    on conflict (target_id) do update set method = excluded.method, header_names = excluded.header_names, login_url = excluded.login_url,
      user_field = excluded.user_field, pass_field = excluded.pass_field, username = excluded.username, logged_in_text = excluded.logged_in_text,
      secret = excluded.secret, updated_by = excluded.updated_by, updated_at = now()`;
}

export type FindingSort = "severity" | "epss" | "cvss";

export interface FindingFilter {
  readonly status?: FindingStatus;
  readonly severity?: Severity;
  readonly targetId?: string;
  /** Matches the finding's own tags or its target's, case blind. */
  readonly tag?: string;
  /** Only these findings. */
  readonly ids?: readonly string[];
  readonly sort?: FindingSort;
  /** For paging: at most this many, after skipping offset. */
  readonly limit?: number;
  readonly offset?: number;
}

/** The order for each sort. A function, so it can use SEVERITY_ORDER defined further down. */
function sortSql(sort: FindingSort): typeof SEVERITY_ORDER {
  if (sort === "epss") return sql`f.kev desc, f.epss desc nulls last, ${SEVERITY_ORDER}`;
  if (sort === "cvss") return sql`f.cvss_score desc nulls last, ${SEVERITY_ORDER}`;
  return SEVERITY_ORDER;
}

export async function listFindings(workspaceId: string, filter: FindingFilter = {}): Promise<readonly FindingRow[]> {
  const rows = await sql`
    select f.*, t.host, t.tags as target_tags from findings f join targets t on t.id = f.target_id
    where f.workspace_id = ${workspaceId}
      ${filter.status ? sql`and f.status = ${filter.status}` : sql``}
      ${filter.severity ? sql`and f.severity = ${filter.severity}` : sql``}
      ${filter.targetId ? sql`and f.target_id = ${filter.targetId}` : sql``}
      ${filter.tag ? sql`and exists (select 1 from unnest(f.tags || t.tags) as tag where lower(tag) = lower(${filter.tag}))` : sql``}
      ${filter.ids ? sql`and f.id in ${sql(filter.ids.length ? [...filter.ids] : ["00000000-0000-0000-0000-000000000000"])}` : sql``}
    order by ${sortSql(filter.sort ?? "severity")}, f.last_seen_at desc, f.id
    ${filter.limit ? sql`limit ${filter.limit} offset ${filter.offset ?? 0}` : sql``}`;
  return rows.map(toFinding);
}

export async function getFinding(workspaceId: string, id: string): Promise<FindingRow | undefined> {
  const [row] = await sql`select f.*, t.host, t.tags as target_tags from findings f join targets t on t.id = f.target_id where f.workspace_id = ${workspaceId} and f.id = ${id}`;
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

export interface SubdomainRow {
  readonly id: string;
  readonly targetId: string;
  readonly rootHost: string;
  readonly host: string;
  readonly addresses: readonly string[];
  readonly cname: string | null;
  readonly isNew: boolean;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  /** The target for this name, if the workspace already watches it. */
  readonly watchedTargetId: string | null;
}

const NEW_DAYS = 7;
const DEFAULT_SUBDOMAIN_LIMIT = 6;

function toSubdomain(row: Row): SubdomainRow {
  return {
    id: String(row.id),
    targetId: String(row.target_id),
    rootHost: String(row.root_host),
    host: String(row.host),
    addresses: Array.isArray(row.addresses) ? row.addresses.map(String) : [],
    cname: row.cname ? String(row.cname) : null,
    isNew: Boolean(row.is_new),
    firstSeenAt: asDate(row.first_seen_at) ?? new Date(),
    lastSeenAt: asDate(row.last_seen_at) ?? new Date(),
    watchedTargetId: row.watched_id ? String(row.watched_id) : null,
  };
}

// "New" means found in the last week by a later search. The first search finds everything at once, so its names aren't new.
const SUBDOMAIN_SELECT = sql`
  select s.*, r.host as root_host, w.id as watched_id,
    s.first_seen_at > now() - ${NEW_DAYS} * interval '1 day'
      and s.first_seen_scan_id is distinct from (
        select x.first_seen_scan_id from subdomains x where x.target_id = s.target_id order by x.first_seen_at limit 1) as is_new
  from subdomains s
  join targets r on r.id = s.target_id
  left join targets w on w.workspace_id = s.workspace_id and w.host = s.host`;

/** Every name found under one main domain: live ones first, new ones first among those. */
export async function listSubdomains(workspaceId: string, targetId: string): Promise<readonly SubdomainRow[]> {
  const rows = await sql`
    ${SUBDOMAIN_SELECT}
    where s.workspace_id = ${workspaceId} and s.target_id = ${targetId}
    order by cardinality(s.addresses) = 0, is_new desc, s.host`;
  return rows.map(toSubdomain);
}

/** The newest live names across the workspace, and how many live names there are in all. */
export async function recentSubdomains(workspaceId: string, limit = DEFAULT_SUBDOMAIN_LIMIT): Promise<{ readonly rows: readonly SubdomainRow[]; readonly live: number }> {
  const [rows, [count]] = await Promise.all([
    sql`
      ${SUBDOMAIN_SELECT}
      where s.workspace_id = ${workspaceId} and cardinality(s.addresses) > 0
      order by is_new desc, s.first_seen_at desc, s.host limit ${limit}`,
    sql`select count(*)::int as live from subdomains where workspace_id = ${workspaceId} and cardinality(addresses) > 0`,
  ]);
  return { rows: rows.map(toSubdomain), live: count.live };
}

const UUID_LENGTH = 36;
const UUID_PARTS = 5;
/** Route ids come from the URL; anything that isn't shaped like a uuid would make Postgres throw. */
const UUID_CHARS = "0123456789abcdef-";
export const looksLikeId = (value: string): boolean =>
  value.length === UUID_LENGTH && value.split("-").length === UUID_PARTS && [...value.toLowerCase()].every((char) => UUID_CHARS.includes(char));

export interface DashboardData {
  /** Severities of problems that were open at the start of the range, for the score change. */
  readonly openThen: readonly Severity[];
  readonly accepted: number;
  readonly closedInRange: number;
  readonly running: number;
  readonly scheduled: number;
  /** The open problems that cost the most points. */
  readonly topIssues: readonly FindingRow[];
  /** Problems first found in the range, newest first. */
  readonly recentRisks: readonly FindingRow[];
}

const TOP_ISSUES = 3;
const RECENT_RISKS = 5;
const SEVERITY_ORDER = sql`case f.severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end`;

/** Everything the overview shows beyond targets and scans. `since` is the start of the picked range. */
export async function dashboardData(workspaceId: string, since: Date): Promise<DashboardData> {
  const [[counts], then, top, recent] = await Promise.all([
    sql`
      select
        (select count(*)::int from findings where workspace_id = ${workspaceId} and status in ('accepted','false_positive')) as accepted,
        (select count(*)::int from findings where workspace_id = ${workspaceId} and status = 'fixed' and fixed_at >= ${since}) as closed,
        (select count(*)::int from scans where workspace_id = ${workspaceId} and status in ('queued','running')) as running,
        (select count(*)::int from targets where workspace_id = ${workspaceId} and schedule <> 'off' and next_run_at is not null) as scheduled`,
    // Open back then: already found, and either still open or fixed after that day.
    sql`
      select severity from findings
      where workspace_id = ${workspaceId} and first_seen_at <= ${since}
        and (status = 'open' or (status = 'fixed' and fixed_at > ${since}))`,
    sql`
      select f.*, t.host from findings f join targets t on t.id = f.target_id
      where f.workspace_id = ${workspaceId} and f.status = 'open' and f.severity <> 'info'
      order by ${SEVERITY_ORDER}, f.first_seen_at limit ${TOP_ISSUES}`,
    sql`
      select f.*, t.host from findings f join targets t on t.id = f.target_id
      where f.workspace_id = ${workspaceId} and f.status = 'open' and f.first_seen_at >= ${since}
      order by f.first_seen_at desc, ${SEVERITY_ORDER} limit ${RECENT_RISKS}`,
  ]);
  return {
    openThen: asSeverities(then.map((row) => row.severity)),
    accepted: Number(counts.accepted),
    closedInRange: Number(counts.closed),
    running: Number(counts.running),
    scheduled: Number(counts.scheduled),
    topIssues: top.map(toFinding),
    recentRisks: recent.map(toFinding),
  };
}

// ---------- Agents ----------

export interface AgentRow {
  readonly id: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly lastSeenAt: Date | null;
  readonly online: boolean;
  readonly version: string;
  readonly hostname: string;
  readonly os: string;
  readonly networks: readonly { readonly id: string; readonly network: string }[];
}

export async function listAgents(workspaceId: string): Promise<readonly AgentRow[]> {
  const rows = await sql`
    select a.*, a.last_seen_at > now() - ${ONLINE_SECONDS} * interval '1 second' as online,
      coalesce((select json_agg(json_build_object('id', t.id, 'network', t.host) order by t.host) from targets t where t.agent_id = a.id), '[]') as networks
    from agents a where a.workspace_id = ${workspaceId} order by a.created_at`;
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    createdAt: asDate(row.created_at) ?? new Date(),
    lastSeenAt: asDate(row.last_seen_at),
    online: Boolean(row.online),
    version: String(row.version ?? ""),
    hostname: String(row.hostname ?? ""),
    os: String(row.os ?? ""),
    networks: (Array.isArray(row.networks) ? row.networks : []).map((item: Row) => ({ id: String(item.id), network: String(item.network) })),
  }));
}

// ---------- Nessus ----------

export interface NessusScanRow {
  readonly scanId: string;
  readonly name: string;
  readonly status: string;
  readonly modifiedAt: Date | null;
  readonly importedModifiedAt: Date | null;
  readonly picked: boolean;
}

/** A connected Nessus or Tenable account. The API keys never leave the database. */
export interface NessusLinkRow {
  readonly baseUrl: string;
  readonly allowSelfSigned: boolean;
  /** True while a sync is waiting for the worker. */
  readonly syncPending: boolean;
  readonly syncedAt: Date | null;
  readonly error: string;
  readonly scans: readonly NessusScanRow[];
}

export async function getNessusLink(workspaceId: string): Promise<NessusLinkRow | undefined> {
  const [link] = await sql`select base_url, allow_self_signed, sync_requested_at, synced_at, error from nessus_links where workspace_id = ${workspaceId}`;
  if (!link) return undefined;
  const scans = await sql`select * from nessus_scans where workspace_id = ${workspaceId} order by picked desc, modified_at desc nulls last, name`;
  return {
    baseUrl: String(link.base_url),
    allowSelfSigned: Boolean(link.allow_self_signed),
    syncPending: link.sync_requested_at !== null,
    syncedAt: asDate(link.synced_at),
    error: String(link.error ?? ""),
    scans: scans.map((row) => ({
      scanId: String(row.scan_id),
      name: String(row.name),
      status: String(row.status),
      modifiedAt: asDate(row.modified_at),
      importedModifiedAt: asDate(row.imported_modified_at),
      picked: Boolean(row.picked),
    })),
  };
}

/** Every tag used in the workspace, on targets or findings, for the filter row. */
export async function listTags(workspaceId: string): Promise<readonly string[]> {
  const rows = await sql`
    select min(tag) as tag from (
      select unnest(tags) as tag from targets where workspace_id = ${workspaceId}
      union all
      select unnest(tags) as tag from findings where workspace_id = ${workspaceId}
    ) all_tags group by lower(tag) order by lower(tag)`;
  return rows.map((row) => String(row.tag));
}

/** Why each accepted finding was accepted: the note on the latest move to accepted, by a person or a rule. */
export async function acceptedReasons(workspaceId: string): Promise<ReadonlyMap<string, string>> {
  const rows = await sql`
    select distinct on (e.finding_id) e.finding_id, e.note
    from finding_events e join findings f on f.id = e.finding_id
    where f.workspace_id = ${workspaceId} and f.status = 'accepted' and e.to_status = 'accepted'
    order by e.finding_id, e.created_at desc`;
  return new Map(rows.filter((row) => row.note).map((row) => [String(row.finding_id), String(row.note)]));
}
