// SOC 2 evidence packs: the period rules, the queue, and the history kept for removed targets.
import { sql } from "./db";
import { appUrl } from "./email";
import type { Severity } from "./findings";

/** How long a finished pack can be downloaded before its file is deleted. */
export const PACK_DAYS = 30;
/** How long a removed target's history is kept for packs. A 12-month audit plus a month to ask for it. */
export const ARCHIVE_DAYS = 400;
/** The longest period one pack covers. */
export const MAX_PERIOD_DAYS = 400;
/** Packs one workspace can ask for in a day. */
export const PACKS_PER_DAY = 10;
/** A pack bigger than this stops and fails. */
export const MAX_PACK_BYTES = 500_000_000;
export const EVIDENCE_DIR = process.env.EVIDENCE_DIR ?? "/data/evidence";

const DAY_MS = 86_400_000;
const QUARTER = 3;
const HALF_YEAR = 6;
const YEAR = 12;
const PRESET_MONTHS = [QUARTER, HALF_YEAR, YEAR] as const;
export type PresetMonths = (typeof PRESET_MONTHS)[number];
export const PERIOD_PRESETS: readonly PresetMonths[] = PRESET_MONTHS;

export type PackStatus = "queued" | "building" | "ready" | "failed" | "expired";
const PACK_STATUSES: readonly PackStatus[] = ["queued", "building", "ready", "failed", "expired"];
const isPackStatus = (value: string): value is PackStatus => PACK_STATUSES.some((status) => status === value);

export interface Period {
  /** First day, as YYYY-MM-DD. */
  readonly start: string;
  /** Last day, included, as YYYY-MM-DD. */
  readonly end: string;
}

const ISO_DAY_LENGTH = 10;

// Matches "2026-03-01"; rejects "2026-3-1" and "03/01/2026". https://regex101.com/r/0Wb1nK/1
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD, or null. "2026-02-30" is not real. */
export function parseDay(input: string): Date | null {
  const text = input.trim();
  if (!ISO_DATE.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, ISO_DAY_LENGTH) !== text ? null : date;
}
export const dayText = (date: Date): string => date.toISOString().slice(0, ISO_DAY_LENGTH);

/** The last N months ending today: "last 3 months" on 2026-12-18 is 2026-09-19 to 2026-12-18. */
export function presetPeriod(months: PresetMonths, today: Date = new Date()): Period {
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months, end.getUTCDate() + 1));
  return { start: dayText(start), end: dayText(end) };
}

/** Checks a period someone typed. The end can't be in the future, and the period can't be longer than MAX_PERIOD_DAYS. */
export function checkPeriod(startText: string, endText: string, today: Date = new Date()): { readonly ok: true; readonly period: Period } | { readonly ok: false; readonly error: string } {
  const start = parseDay(startText);
  const end = parseDay(endText);
  if (!start || !end) return { ok: false, error: "Enter both dates as YYYY-MM-DD." };
  const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (end.getTime() > todayDay) return { ok: false, error: "The end date can't be in the future." };
  if (start > end) return { ok: false, error: "The start date must come before the end date." };
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
  if (days > MAX_PERIOD_DAYS) return { ok: false, error: `A pack covers ${MAX_PERIOD_DAYS} days at most. Make two packs for a longer period.` };
  return { ok: true, period: { start: dayText(start), end: dayText(end) } };
}

/** The moments a period covers: from the start of its first day to the end of its last, in UTC. */
export function periodBounds(period: Period): { readonly from: Date; readonly until: Date } {
  const from = new Date(`${period.start}T00:00:00Z`);
  const until = new Date(new Date(`${period.end}T00:00:00Z`).getTime() + DAY_MS);
  return { from, until };
}

// ---------- Removed targets ----------

/**
 * Removes a target but keeps its scans, findings and finding history in archived_targets, so evidence packs still show them.
 * Runs in one transaction: the copy and the delete happen together or not at all.
 */
export async function archiveAndDeleteTarget(workspaceId: string, targetId: string, userId: string | null): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [copied] = await tx`
      insert into archived_targets (id, workspace_id, host, verify_method, verified_at, schedule, added_at, archived_by, scans, findings, events)
      select t.id, t.workspace_id, t.host, t.verify_method, t.verified_at, t.schedule, t.created_at, ${userId},
        coalesce((select jsonb_agg(jsonb_build_object(
          'id', s.id, 'trigger', s.trigger, 'status', s.status, 'checks', s.checks, 'steps', s.steps, 'error', s.error,
          'requested_by', (select email from users where id = s.requested_by),
          'created_at', s.created_at, 'started_at', s.started_at, 'finished_at', s.finished_at) order by s.created_at)
          from scans s where s.target_id = t.id), '[]'),
        coalesce((select jsonb_agg(jsonb_build_object(
          'id', f.id, 'scanner', f.scanner, 'severity', f.severity, 'scanner_severity', f.scanner_severity, 'title', f.title,
          'status', f.status, 'tags', f.tags, 'rule', (select reason from risk_rules where id = f.rule_id),
          'first_seen_at', f.first_seen_at, 'last_seen_at', f.last_seen_at, 'fixed_at', f.fixed_at) order by f.first_seen_at)
          from findings f where f.target_id = t.id), '[]'),
        coalesce((select jsonb_agg(jsonb_build_object(
          'finding_id', e.finding_id, 'title', f.title, 'kind', e.kind, 'from_status', e.from_status, 'to_status', e.to_status,
          'note', e.note, 'by', (select email from users where id = e.user_id), 'created_at', e.created_at) order by e.created_at)
          from finding_events e join findings f on f.id = e.finding_id where f.target_id = t.id), '[]')
      from targets t where t.id = ${targetId} and t.workspace_id = ${workspaceId}
      on conflict (id) do nothing
      returning id`;
    if (!copied) return false;
    await tx`delete from targets where id = ${targetId} and workspace_id = ${workspaceId}`;
    return true;
  });
}

/** Deletes removed-target history older than ARCHIVE_DAYS. */
export async function purgeArchivedTargets(): Promise<number> {
  const gone = await sql`delete from archived_targets where archived_at < now() - make_interval(days => ${ARCHIVE_DAYS}) returning id`;
  return gone.length;
}

// ---------- Packs ----------

export interface PackSummary {
  readonly workspace: string;
  readonly period: Period;
  /** The first day with data, when the workspace is younger than the period. */
  readonly dataFrom: string | null;
  readonly made: string;
  readonly targets: readonly { readonly host: string; readonly schedule: string; readonly method: string | null; readonly removedAt: string | null; readonly scans: number; readonly lastScan: string | null }[];
  readonly scans: { readonly total: number; readonly done: number; readonly failed: number; readonly scheduled: number };
  readonly found: Readonly<Record<Severity, number>>;
  readonly fixed: Readonly<Record<Severity, number>>;
  /** Median days from first seen to fixed, per severity, for findings fixed in the period. Null when none were fixed. */
  readonly daysToFix: Readonly<Record<Severity, number | null>>;
  /** Critical and high findings still open, accepted or marked false positive at the end of the period. */
  readonly openItems: readonly { readonly host: string; readonly title: string; readonly severity: Severity; readonly status: string; readonly since: string; readonly note: string }[];
  readonly openItemsMore: number;
  readonly members: number;
  readonly membersWithout2fa: number;
  readonly files: readonly { readonly name: string; readonly rows: number }[];
}

export interface PackRow {
  readonly id: string;
  readonly period: Period;
  readonly status: PackStatus;
  readonly error: string | null;
  readonly fileName: string | null;
  readonly size: number | null;
  readonly sha256: string | null;
  readonly source: "app" | "api";
  readonly requestedBy: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
  readonly expiresAt: Date | null;
}

const toPack = (row: Record<string, unknown>): PackRow => {
  const status = String(row.status);
  return {
    id: String(row.id),
    period: { start: dayText(new Date(String(row.period_start_text))), end: dayText(new Date(String(row.period_end_text))) },
    status: isPackStatus(status) ? status : "failed",
    error: row.error ? String(row.error) : null,
    fileName: row.file_name ? String(row.file_name) : null,
    size: row.size === null || row.size === undefined ? null : Number(row.size),
    sha256: row.sha256 ? String(row.sha256) : null,
    source: row.source === "api" ? "api" : "app",
    requestedBy: row.email ? String(row.email) : null,
    createdAt: new Date(String(row.created_at)),
    finishedAt: row.finished_at ? new Date(String(row.finished_at)) : null,
    expiresAt: row.expires_at ? new Date(String(row.expires_at)) : null,
  };
};

const PACK_COLUMNS = sql`p.id, to_char(p.period_start, 'YYYY-MM-DD') as period_start_text, to_char(p.period_end, 'YYYY-MM-DD') as period_end_text,
  p.status, p.error, p.file_name, p.size, p.sha256, p.source, u.email, p.created_at, p.finished_at, p.expires_at`;

const PACK_LIST = 20;

export async function listPacks(workspaceId: string): Promise<readonly PackRow[]> {
  const rows = await sql`select ${PACK_COLUMNS} from evidence_packs p left join users u on u.id = p.requested_by where p.workspace_id = ${workspaceId} order by p.created_at desc limit ${PACK_LIST}`;
  return rows.map(toPack);
}

export async function getPack(workspaceId: string, id: string): Promise<PackRow | undefined> {
  const [row] = await sql`select ${PACK_COLUMNS} from evidence_packs p left join users u on u.id = p.requested_by where p.workspace_id = ${workspaceId} and p.id = ${id}`;
  return row ? toPack(row) : undefined;
}

export type QueueResult = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly code: "busy" | "daily_limit"; readonly error: string; readonly id?: string };

/** Queues a pack. Only one can be in the works per workspace, and only PACKS_PER_DAY a day. */
export async function queuePack(workspaceId: string, period: Period, userId: string | null, source: "app" | "api"): Promise<QueueResult> {
  const [busy] = await sql`select id from evidence_packs where workspace_id = ${workspaceId} and status in ('queued', 'building')`;
  if (busy) return { ok: false, code: "busy", error: "A pack is already being made. Wait for it to finish.", id: String(busy.id) };
  const [{ count }] = await sql`select count(*)::int as count from evidence_packs where workspace_id = ${workspaceId} and created_at > now() - interval '1 day'`;
  if (Number(count) >= PACKS_PER_DAY) return { ok: false, code: "daily_limit", error: `Up to ${PACKS_PER_DAY} packs a day. Try again tomorrow.` };
  const inserted = await sql`
    insert into evidence_packs (workspace_id, period_start, period_end, requested_by, source)
    values (${workspaceId}, ${period.start}, ${period.end}, ${userId}, ${source})
    on conflict do nothing returning id`;
  const [row] = inserted;
  return row ? { ok: true, id: String(row.id) } : { ok: false, code: "busy", error: "A pack is already being made. Wait for it to finish." };
}

/** Where API callers download a ready pack. */
export const packUrl = (pack: PackRow): string => appUrl(`/api/v1/evidence/${pack.id}/download`);

/** The API's view of a pack. */
export function packJson(pack: PackRow, downloadUrl: string | null): Record<string, unknown> {
  return {
    id: pack.id,
    status: pack.status,
    period_start: pack.period.start,
    period_end: pack.period.end,
    error: pack.error,
    file_name: pack.fileName,
    size: pack.size,
    sha256: pack.sha256,
    created_at: pack.createdAt.toISOString(),
    finished_at: pack.finishedAt?.toISOString() ?? null,
    expires_at: pack.expiresAt?.toISOString() ?? null,
    download_url: pack.status === "ready" ? downloadUrl : null,
  };
}

/** "acme-dental-evidence-2026-01-01-to-2026-12-31.zip": letters, numbers and dashes only. */
export function packFileName(workspace: string, period: Period): string {
  const slug = workspace.toLowerCase().normalize("NFKD").replace(NOT_SLUG, "-").replace(EDGE_DASHES, "").slice(0, MAX_SLUG) || "workspace";
  return `${slug}-evidence-${period.start}-to-${period.end}.zip`;
}
// Matches each run of characters that aren't a-z or 0-9, like " & " in "acme & co"; leaves "acme". https://regex101.com/r/tq1xVb/1
const NOT_SLUG = /[^a-z0-9]+/g;
// Matches dashes at the start or end, like "-acme-"; leaves "ac-me" alone in the middle. https://regex101.com/r/3NvQnS/1
const EDGE_DASHES = /^-+|-+$/g;
const MAX_SLUG = 60;
