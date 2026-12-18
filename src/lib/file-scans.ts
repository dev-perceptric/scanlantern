// File scanning: send a file to the internal scan service, save the result, and queue the callback.
// Files wait in a temp file on disk while they are scanned, then are removed. Only the result is saved.
import { safeDownload } from "./checks/http";
import { decrypt, encrypt, randomToken } from "./crypto";
import { sql } from "./db";
import { appUrl } from "./email";
import { checkHookUrl } from "./alert-format";
import { HostError, resolvePublic } from "./net";
import type { Plan } from "./plans";
import { newTempPath, postFile, removeTemp, type TempFile } from "./upload-stream";

export const FILE_VERDICTS = ["clean", "risky", "malicious"] as const;
export type FileVerdict = (typeof FILE_VERDICTS)[number];
export const isFileVerdict = (value: string): value is FileVerdict => FILE_VERDICTS.some((verdict) => verdict === value);

export const FILE_SOURCES = ["api", "url", "app"] as const;
export type FileSource = (typeof FILE_SOURCES)[number];

export const FINDING_LEVELS = ["malicious", "risky", "info"] as const;
export type FindingLevel = (typeof FINDING_LEVELS)[number];

const SERVICE_URL = process.env.FILESCAN_URL ?? "http://filescan:8080";
// Base wait for a scan, plus time per megabyte: a 2 GB file can take several minutes.
const SCAN_TIMEOUT_MS = 300_000;
const SCAN_MS_PER_MB = 400;
const FETCH_TIMEOUT_MS = 60_000;
const BYTES_PER_MB = 1_048_576;
const MAX_NAME = 255;
const MAX_META_KEYS = 10;
const MAX_META_KEY = 40;
const MAX_META_VALUE = 200;
const SERVICE_DOWN = 503;
const HTTP_OK = 200;
const HTTP_ERROR_FROM = 400;
const SECRET_PREFIX = "whsec_";

export interface FileFinding {
  readonly code: string;
  readonly engine: string;
  readonly level: FindingLevel;
  readonly name: string;
  readonly detail: string;
}

export interface FileScanRow {
  readonly id: string;
  readonly workspaceId: string;
  readonly source: FileSource;
  readonly status: "queued" | "scanning" | "done" | "failed";
  readonly fileName: string;
  readonly sourceUrl: string | null;
  readonly size: number | null;
  readonly mime: string | null;
  readonly kind: string | null;
  readonly sha256: string | null;
  readonly sha1: string | null;
  readonly md5: string | null;
  readonly verdict: FileVerdict | null;
  readonly findings: readonly FileFinding[];
  readonly engines: Readonly<Record<string, unknown>> | null;
  readonly metadata: Readonly<Record<string, string>>;
  readonly error: string | null;
  readonly callbackUrl: string | null;
  readonly callbackStatus: string | null;
  readonly callbackAttempts: number;
  readonly callbackError: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
  readonly requestedBy: string | null;
}

/** What the scan service sends back. */
interface ServiceReply {
  readonly verdict: FileVerdict;
  readonly findings: readonly FileFinding[];
  readonly file: { readonly size: number; readonly mime: string; readonly kind: string; readonly sha256: string; readonly sha1: string; readonly md5: string };
  readonly engines: Readonly<Record<string, unknown>>;
}

export type Checked<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const STATUSES: ReadonlySet<string> = new Set(["queued", "scanning", "done", "failed"]);

function toRow(row: Record<string, unknown>): FileScanRow {
  const verdict = String(row.verdict ?? "");
  const source = String(row.source);
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    source: FILE_SOURCES.find((known) => known === source) ?? "api",
    status: STATUSES.has(String(row.status)) ? (row.status as FileScanRow["status"]) : "failed", // checked against STATUSES
    fileName: String(row.file_name ?? ""),
    sourceUrl: row.source_url ? String(row.source_url) : null,
    size: row.size === null || row.size === undefined ? null : Number(row.size),
    mime: row.mime ? String(row.mime) : null,
    kind: row.kind ? String(row.kind) : null,
    sha256: row.sha256 ? String(row.sha256) : null,
    sha1: row.sha1 ? String(row.sha1) : null,
    md5: row.md5 ? String(row.md5) : null,
    verdict: isFileVerdict(verdict) ? verdict : null,
    findings: Array.isArray(row.findings) ? (row.findings as FileFinding[]) : [], // jsonb we wrote ourselves in finishScan
    engines: row.engines && typeof row.engines === "object" ? (row.engines as Record<string, unknown>) : null, // jsonb object we wrote
    metadata: row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, string>) : {}, // jsonb from cleanMetadata
    error: row.error ? String(row.error) : null,
    callbackUrl: row.callback_url ? String(row.callback_url) : null,
    callbackStatus: row.callback_status ? String(row.callback_status) : null,
    callbackAttempts: Number(row.callback_attempts ?? 0),
    callbackError: row.callback_error ? String(row.callback_error) : null,
    createdAt: new Date(String(row.created_at)),
    finishedAt: row.finished_at ? new Date(String(row.finished_at)) : null,
    requestedBy: row.requested_by ? String(row.requested_by) : null,
  };
}

// ---------- Limits ----------

export const maxBytes = (plan: Plan): number => plan.fileMb * BYTES_PER_MB;

/** File scans used this calendar month (UTC), and the plan's limit. */
export async function fileQuota(workspaceId: string, plan: Plan): Promise<{ readonly used: number; readonly limit: number }> {
  const [row] = await sql`
    select count(*)::int as used from file_scans
    where workspace_id = ${workspaceId} and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;
  return { used: Number(row.used), limit: plan.fileScans };
}

// ---------- Input checks ----------

// Splits a path on either slash. Matches "/" in "a/b.pdf" and "\\" in "C:\\x.doc"; leaves "report.pdf" whole.
// Try it: https://regex101.com/?regex=%5B%5C%5C%2F%5D&testString=C%3A%5Cdocs%2Freport.pdf
const PATH_SEPARATOR = /[\\/]/;

/** Cleans a file name: no folders, no control characters, at most 255 characters. */
export function cleanName(input: string): string {
  const base = input.split(PATH_SEPARATOR).pop() ?? "";
  return [...base].filter((char) => char >= " " && char !== "\u007f").join("").trim().slice(0, MAX_NAME);
}

/** Up to 10 string keys and values the caller wants back with the result. Accepts a JSON object or a JSON string of one. */
export function cleanMetadata(input: unknown): Checked<Readonly<Record<string, string>>> {
  if (input === undefined || input === null || input === "") return { ok: true, value: {} };
  const parsed: unknown = typeof input === "string" ? parseJson(input) : input;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "metadata must be a JSON object of strings." };
  const entries = Object.entries(parsed);
  if (entries.length > MAX_META_KEYS) return { ok: false, error: `metadata can have up to ${MAX_META_KEYS} keys.` };
  const bad = entries.find(([key, value]) => key.length > MAX_META_KEY || typeof value !== "string" || value.length > MAX_META_VALUE);
  if (bad) return { ok: false, error: `metadata keys must be up to ${MAX_META_KEY} characters and values strings of up to ${MAX_META_VALUE}.` };
  return { ok: true, value: Object.fromEntries(entries.map(([key, value]) => [key, String(value)])) };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A callback URL must be HTTPS and point at a public address. */
export async function cleanCallback(input: unknown): Promise<Checked<string | null>> {
  if (input === undefined || input === null || input === "") return { ok: true, value: null };
  const checked = checkHookUrl("webhook", String(input));
  if (!checked.ok) return { ok: false, error: `callback: ${checked.error}` };
  try {
    await resolvePublic(checked.host);
  } catch (error) {
    return { ok: false, error: error instanceof HostError ? "callback: the host must have a public internet address." : "callback: that host can't be reached." };
  }
  return { ok: true, value: checked.url };
}

/** A URL to fetch and scan: http or https, with a host that has a public address. */
export async function checkSourceUrl(input: unknown): Promise<Checked<string>> {
  const shape = cleanSourceUrl(input);
  if (!shape.ok) return shape;
  try {
    await resolvePublic(new URL(shape.value).hostname);
  } catch (error) {
    return { ok: false, error: error instanceof HostError ? "url: the host must have a public internet address." : "url: that host can't be reached." };
  }
  return shape;
}

/** The shape of a URL to fetch: http or https, no user name or password. */
export function cleanSourceUrl(input: unknown): Checked<string> {
  const text = String(input ?? "").trim();
  const parsed = URL.canParse(text) ? new URL(text) : null;
  if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) return { ok: false, error: "url must be a full http:// or https:// address." };
  if (parsed.username || parsed.password) return { ok: false, error: "Leave the user name and password out of the url." };
  return { ok: true, value: parsed.toString() };
}

// ---------- Saving and scanning ----------

export interface NewFileScan {
  readonly workspaceId: string;
  readonly source: FileSource;
  readonly fileName: string;
  readonly sourceUrl?: string | null;
  readonly callbackUrl?: string | null;
  readonly metadata?: Readonly<Record<string, string>>;
  readonly apiKeyId?: string | null;
  readonly userId?: string | null;
}

export async function createFileScan(input: NewFileScan): Promise<string> {
  const [row] = await sql`
    insert into file_scans (workspace_id, source, file_name, source_url, callback_url, callback_status, metadata, api_key_id, requested_by)
    values (${input.workspaceId}, ${input.source}, ${cleanName(input.fileName)}, ${input.sourceUrl ?? null}, ${input.callbackUrl ?? null},
            ${input.callbackUrl ? "waiting" : null}, ${sql.json({ ...(input.metadata ?? {}) })}, ${input.apiKeyId ?? null}, ${input.userId ?? null})
    returning id`;
  return String(row.id);
}

async function callService(file: TempFile, name: string): Promise<ServiceReply> {
  const timeoutMs = SCAN_TIMEOUT_MS + Math.ceil(file.size / BYTES_PER_MB) * SCAN_MS_PER_MB;
  const response = await postFile(`${SERVICE_URL}/scan`, file, { "x-file-name": encodeURIComponent(name) }, timeoutMs);
  const body = parseJson(response.body);
  const reply = body && typeof body === "object" ? (body as Record<string, unknown>) : {}; // checked to be an object
  if (response.status === SERVICE_DOWN) throw new Error("The virus engine is starting or busy. Try again in a minute.");
  if (response.status !== HTTP_OK) throw new Error(String(reply.error ?? `The scan service answered ${response.status}.`));
  return reply as unknown as ServiceReply; // the shape server.py returns on 200
}

async function knownBad(sha256: string): Promise<readonly FileFinding[]> {
  const [row] = await sql`select name, source from bad_hashes where sha256 = ${sha256}`;
  if (!row) return [];
  const name = String(row.name || "Known malware");
  return [{ code: "hash.known-bad", engine: "hashes", level: "malicious", name, detail: `This exact file is on the ${String(row.source)} list of known malware.` }];
}

const worstOf = (findings: readonly FileFinding[], fallback: FileVerdict): FileVerdict =>
  findings.some((finding) => finding.level === "malicious") ? "malicious" : fallback;

/** Scans the temp file, saves the result, and removes the file. Never throws: a failure is saved on the row. */
export async function runFileScan(id: string, file: TempFile): Promise<void> {
  const name = file.name;
  await sql`update file_scans set status = 'scanning' where id = ${id}`;
  try {
    const reply = await callService(file, cleanName(name));
    const findings = [...(await knownBad(reply.file.sha256)), ...reply.findings];
    await sql`
      update file_scans set status = 'done', file_name = coalesce(nullif(file_name, ''), ${cleanName(name)}), verdict = ${worstOf(findings, reply.verdict)}, findings = ${sql.json(findings.map((finding) => ({ ...finding })))},
        engines = ${sql.json({ ...reply.engines })}, size = ${reply.file.size}, mime = ${reply.file.mime}, kind = ${reply.file.kind},
        sha256 = ${reply.file.sha256}, sha1 = ${reply.file.sha1}, md5 = ${reply.file.md5}, finished_at = now(),
        callback_status = case when callback_url is null then null else 'queued' end, callback_next_at = now()
      where id = ${id}`;
  } catch (error) {
    await failFileScan(id, error instanceof Error ? error.message : String(error));
  } finally {
    await removeTemp(file.path);
  }
}

export async function failFileScan(id: string, message: string): Promise<void> {
  await sql`
    update file_scans set status = 'failed', error = ${message.slice(0, MAX_META_VALUE)}, finished_at = now(),
      callback_status = case when callback_url is null then null else 'queued' end, callback_next_at = now()
    where id = ${id}`;
}

const lastPart = (url: string): string => {
  const part = new URL(url).pathname.split("/").pop() ?? "";
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

/** Downloads a file to a temp file, from a public address only, up to the plan's size. The caller scans it, which removes it. */
export async function downloadForScan(url: string, limit: number): Promise<TempFile> {
  const path = await newTempPath();
  const response = await safeDownload(url, path, { timeoutMs: FETCH_TIMEOUT_MS, maxBytes: limit }).catch(async (error: unknown) => {
    await removeTemp(path);
    throw error;
  });
  if (response.status >= HTTP_ERROR_FROM || response.status === 0) {
    await removeTemp(path);
    throw new Error(`The url answered ${response.status}.`);
  }
  if (response.truncated) {
    await removeTemp(path);
    throw new Error(`The file is bigger than ${Math.round(limit / BYTES_PER_MB)} MB.`);
  }
  return { path, size: response.size, name: cleanName(lastPart(response.url)) || "download" };
}

// ---------- Reading ----------

export async function getFileScan(workspaceId: string, id: string): Promise<FileScanRow | undefined> {
  const [row] = await sql`select * from file_scans where id = ${id} and workspace_id = ${workspaceId}`;
  return row ? toRow(row) : undefined;
}

export async function listFileScans(
  workspaceId: string,
  opts: { readonly limit: number; readonly offset?: number; readonly verdict?: FileVerdict | null },
): Promise<readonly FileScanRow[]> {
  const verdict = opts.verdict ?? null;
  const rows = await sql`
    select * from file_scans
    where workspace_id = ${workspaceId} and (${verdict}::text is null or verdict = ${verdict})
    order by created_at desc, id
    limit ${opts.limit} offset ${opts.offset ?? 0}`;
  return rows.map(toRow);
}

const iso = (date: Date | null): string | null => (date ? date.toISOString() : null);

/** The JSON the API returns and callbacks send. */
export function fileScanJson(scan: FileScanRow): Record<string, unknown> {
  return {
    id: scan.id,
    status: scan.status,
    verdict: scan.verdict,
    findings: scan.findings,
    file: { name: scan.fileName, size: scan.size, mime: scan.mime, kind: scan.kind, sha256: scan.sha256, sha1: scan.sha1, md5: scan.md5 },
    source: scan.source,
    source_url: scan.sourceUrl,
    metadata: scan.metadata,
    error: scan.error,
    callback: scan.callbackUrl ? { url: scan.callbackUrl, status: scan.callbackStatus, attempts: scan.callbackAttempts, error: scan.callbackError } : null,
    created_at: iso(scan.createdAt),
    finished_at: iso(scan.finishedAt),
    url: appUrl(`/app/files/${scan.id}`),
  };
}

// ---------- Callback signing ----------

/** The workspace's callback signing secret. Made the first time it is needed. */
export async function callbackSecret(workspaceId: string): Promise<string> {
  const [row] = await sql`select callback_secret_sealed from workspaces where id = ${workspaceId}`;
  if (row?.callback_secret_sealed) return decrypt(String(row.callback_secret_sealed));
  const secret = `${SECRET_PREFIX}${randomToken()}`;
  const [saved] = await sql`
    update workspaces set callback_secret_sealed = coalesce(callback_secret_sealed, ${encrypt(secret)})
    where id = ${workspaceId} returning callback_secret_sealed`;
  return decrypt(String(saved.callback_secret_sealed));
}

/** Replaces the signing secret. Callbacks signed with the old one stop checking out. */
export async function rotateCallbackSecret(workspaceId: string): Promise<void> {
  await sql`update workspaces set callback_secret_sealed = ${encrypt(`${SECRET_PREFIX}${randomToken()}`)} where id = ${workspaceId}`;
}
