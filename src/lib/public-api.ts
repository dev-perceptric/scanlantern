// The public API: keys, the JSON shapes it returns, and the checks every request goes through.
import { NextResponse } from "next/server";
import { rateLimit } from "./auth";
import { randomToken, sha256 } from "./crypto";
import { sql } from "./db";
import { appUrl } from "./email";
import { SEVERITIES, type Severity } from "./findings";
import { planFor, type Plan } from "./plans";
import type { FindingRow, ScanRow, TargetRow } from "./queries";
import { VERIFY_FILE_PATH, dnsRecordName, proofValue } from "./verify";

import { API_ACCESS, type ApiAccess } from "./public-api-labels";

export { API_ACCESS, API_ACCESS_LABEL, isApiAccess, type ApiAccess } from "./public-api-labels";

export const KEY_PREFIX = "sl_";
/** How much of a key the app shows, like "sl_AbCdEfG". */
const SHOWN_CHARS = 10;
export const MAX_KEYS = 20;
export const REQUESTS_PER_MINUTE = 120;
export const MINUTE_SECONDS = 60;
export const MAX_PAGE = 200;
export const DEFAULT_PAGE = 50;

const STATUS_OK = 200;
const STATUS_CREATED = 201;
const STATUS_ACCEPTED = 202;
const STATUS_BAD_REQUEST = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const STATUS_CONFLICT = 409;
const STATUS_TOO_MANY = 429;
const STATUS_TOO_LARGE = 413;
const STATUS_UNAVAILABLE = 503;
export const HTTP = {
  ok: STATUS_OK,
  created: STATUS_CREATED,
  accepted: STATUS_ACCEPTED,
  badRequest: STATUS_BAD_REQUEST,
  unauthorized: STATUS_UNAUTHORIZED,
  forbidden: STATUS_FORBIDDEN,
  notFound: STATUS_NOT_FOUND,
  conflict: STATUS_CONFLICT,
  tooMany: STATUS_TOO_MANY,
  tooLarge: STATUS_TOO_LARGE,
  unavailable: STATUS_UNAVAILABLE,
} as const;

// ---------- Keys ----------

export interface ApiKey {
  readonly id: string;
  readonly name: string;
  readonly access: ApiAccess;
  readonly prefix: string;
  readonly createdBy: string | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
}

/** Makes a key and returns it whole. Only its hash is stored, so this is the one time anyone sees it. */
export async function createKey(workspaceId: string, name: string, access: ApiAccess, userId: string): Promise<string> {
  const key = `${KEY_PREFIX}${randomToken()}`;
  await sql`
    insert into api_keys (workspace_id, name, access, prefix, key_hash, created_by)
    values (${workspaceId}, ${name}, ${access}, ${key.slice(0, SHOWN_CHARS)}, ${sha256(key)}, ${userId})`;
  return key;
}

export async function listKeys(workspaceId: string): Promise<readonly ApiKey[]> {
  const rows = await sql`
    select k.id, k.name, k.access, k.prefix, u.email, k.created_at, k.last_used_at
    from api_keys k left join users u on u.id = k.created_by
    where k.workspace_id = ${workspaceId} and k.revoked_at is null order by k.created_at desc`;
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    access: row.access === "write" ? "write" : "read",
    prefix: String(row.prefix),
    createdBy: row.email ? String(row.email) : null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
    lastUsedAt: row.last_used_at instanceof Date ? row.last_used_at : null,
  }));
}

// ---------- Responses ----------

export const ok = (data: unknown, status: number = HTTP.ok): NextResponse => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export const apiError = (status: number, code: string, message: string): NextResponse =>
  NextResponse.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

export const notFound = (what: string): NextResponse => apiError(HTTP.notFound, "not_found", `No ${what} with that id in this workspace.`);

// ---------- Auth ----------

export interface ApiCaller {
  readonly keyId: string;
  readonly workspaceId: string;
  readonly access: ApiAccess;
  /** The person who made the key. Scans and targets it starts are credited to them. */
  readonly userId: string | null;
  readonly planId: string;
  readonly plan: Plan;
}

const BEARER = "bearer ";
const LAST_USED_EVERY = "1 minute";

/** Checks the key, the plan, the rate limit and the access a route needs. Returns the caller, or the error to send. */
export async function authenticate(request: Request, need: ApiAccess): Promise<ApiCaller | NextResponse> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.toLowerCase().startsWith(BEARER) ? header.slice(BEARER.length).trim() : "";
  if (!key.startsWith(KEY_PREFIX)) return apiError(HTTP.unauthorized, "unauthorized", "Send your API key as: Authorization: Bearer sl_...");
  const [row] = await sql`
    select k.id, k.workspace_id, k.access, k.created_by, w.plan, w.suspended_at
    from api_keys k join workspaces w on w.id = k.workspace_id
    where k.key_hash = ${sha256(key)} and k.revoked_at is null`;
  if (!row) return apiError(HTTP.unauthorized, "unauthorized", "That API key is wrong or was revoked.");
  if (row.suspended_at) return apiError(HTTP.forbidden, "workspace_suspended", "ScanLantern suspended this workspace. Email support@scanlantern.com to sort it out.");
  const plan = planFor(String(row.plan));
  if (!plan.api) return apiError(HTTP.forbidden, "plan", `The ${plan.name} plan doesn't include the API. Upgrade to use it.`);
  if (!(await rateLimit(`api:${String(row.id)}`, REQUESTS_PER_MINUTE, MINUTE_SECONDS))) {
    return apiError(HTTP.tooMany, "rate_limited", `Up to ${REQUESTS_PER_MINUTE} requests a minute per key. Wait a moment and try again.`);
  }
  const access: ApiAccess = row.access === "write" ? "write" : "read";
  if (need === "write" && access !== "write") return apiError(HTTP.forbidden, "read_only", "This key can only read. Make a read and write key to change things.");
  await sql`update api_keys set last_used_at = now() where id = ${row.id} and (last_used_at is null or last_used_at < now() - ${LAST_USED_EVERY}::interval)`;
  return { keyId: String(row.id), workspaceId: String(row.workspace_id), access, userId: row.created_by ? String(row.created_by) : null, planId: String(row.plan), plan };
}

// ---------- Query strings ----------

/** A page size and offset from ?limit= and ?offset=, kept in range. */
export function paging(url: URL): { readonly limit: number; readonly offset: number } {
  const limit = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const offset = Number.parseInt(url.searchParams.get("offset") ?? "", 10);
  return {
    limit: Number.isFinite(limit) ? Math.min(Math.max(limit, 1), MAX_PAGE) : DEFAULT_PAGE,
    offset: Number.isFinite(offset) ? Math.max(offset, 0) : 0,
  };
}

/** Reads a JSON body. Anything that isn't a JSON object becomes an empty one. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The request's JSON object. An empty body counts as {}. Anything that isn't a JSON object gives null. */
export async function jsonBody(request: Request): Promise<Readonly<Record<string, unknown>> | null> {
  const text = await request.text().catch(() => "");
  if (text.trim() === "") return {};
  const parsed = parseJson(text);
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null; // checked to be a plain object
}

export const badJson = (): NextResponse => apiError(HTTP.badRequest, "bad_json", "Send a JSON object in the request body.");

// ---------- JSON shapes ----------

export const iso = (date: Date | null): string | null => (date ? date.toISOString() : null);

export const severityCounts = (severities: readonly Severity[]): Readonly<Record<Severity, number>> =>
  Object.fromEntries(SEVERITIES.map((severity) => [severity, severities.filter((item) => item === severity).length])) as Record<Severity, number>; // every severity is filled in

export function targetJson(target: TargetRow): Record<string, unknown> {
  return {
    id: target.id,
    host: target.host,
    verified: Boolean(target.verifiedAt) && !target.verifyLapsed,
    verified_at: iso(target.verifiedAt),
    verification: target.verifiedAt && !target.verifyLapsed ? null : {
      dns_txt: { name: dnsRecordName(target.host), value: proofValue(target.verifyToken) },
      file: { url: `https://${target.host}${VERIFY_FILE_PATH}`, content: proofValue(target.verifyToken) },
    },
    grade: target.grade,
    open_findings: severityCounts(target.openSeverities),
    tags: target.tags,
    schedule: target.schedule,
    next_scan_at: iso(target.nextRunAt),
    last_scan_at: iso(target.lastScanAt),
    internal_agent: target.agentName,
    created_at: iso(target.createdAt),
    url: appUrl(`/app/targets/${target.id}`),
  };
}

export function scanJson(scan: ScanRow): Record<string, unknown> {
  return {
    id: scan.id,
    target_id: scan.targetId,
    host: scan.host,
    status: scan.status,
    trigger: scan.trigger,
    checks: scan.checks,
    steps: scan.steps.map((step) => ({ scanner: step.scanner, status: step.status, found: step.found ?? null, note: step.note ?? null })),
    error: scan.error,
    created_at: iso(scan.createdAt),
    started_at: iso(scan.startedAt),
    finished_at: iso(scan.finishedAt),
    url: appUrl(`/app/scans/${scan.id}`),
  };
}

export function findingJson(finding: FindingRow): Record<string, unknown> {
  return {
    id: finding.id,
    target_id: finding.targetId,
    host: finding.host,
    severity: finding.severity,
    scanner_severity: finding.scannerSeverity,
    status: finding.status,
    title: finding.title,
    summary: finding.summary,
    fix: finding.fix,
    evidence: finding.evidence,
    references: finding.refs,
    cves: finding.cves,
    cvss_score: finding.cvssScore,
    cvss_vector: finding.cvssVector,
    epss: finding.epss,
    known_exploited: finding.kev,
    tags: finding.tags,
    scanner: finding.scanner,
    reopened: finding.reopened,
    first_seen_at: iso(finding.firstSeenAt),
    last_seen_at: iso(finding.lastSeenAt),
    fixed_at: iso(finding.fixedAt),
    url: appUrl(`/app/findings/${finding.id}`),
  };
}
