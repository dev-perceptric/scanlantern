// File scan jobs: post results to callback URLs, close scans that were cut off, drop old results,
// and keep the list of known bad file hashes (MalwareBazaar) up to date.
import { sql } from "../src/lib/db";
import { signWebhook } from "../src/lib/alert-format";
import { callbackSecret, fileScanJson, getFileScan } from "../src/lib/file-scans";
import { HostError, resolvePublic } from "../src/lib/net";
import { ALERT_USER_AGENT } from "../src/lib/scanner-info";

const SEND_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 6;
const BATCH = 10;
const MAX_ERROR = 300;
const STUCK_MINUTES = 5;
const STALE_MINUTES = 15;
const KEEP_DAYS = 90;
const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 299;
const CLIENT_ERROR_MIN = 400;
const CLIENT_ERROR_MAX = 499;
const TOO_MANY_REQUESTS = 429;
const MS_PER_SECOND = 1000;
const BACKOFF_BASE = 2;
const HASH_EVERY_MS = 3_600_000;
const HASH_TIMEOUT_MS = 120_000;
const HASH_BATCH = 1000;
const SIGNATURE_FIELD = 8;
const HASH_SOURCE = "MalwareBazaar";
const EXPORT_URL = "https://mb-api.abuse.ch/v2/files/exports";

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

interface Claimed {
  readonly id: string;
  readonly workspaceId: string;
  readonly url: string;
  readonly attempts: number;
}

interface Outcome {
  readonly ok: boolean;
  readonly error: string | null;
  readonly retry: boolean;
}

const failure = (error: string, retry = true): Outcome => ({ ok: false, error: error.slice(0, MAX_ERROR), retry });
const errorText = (error: unknown): string => {
  if (error instanceof Error && error.name === "TimeoutError") return `No answer within ${SEND_TIMEOUT_MS / MS_PER_SECOND} seconds.`;
  return error instanceof Error ? error.message : String(error);
};

/** Posts the result, signed with the workspace's callback secret. The host is checked again right before sending. */
async function send(item: Claimed): Promise<Outcome> {
  const scan = await getFileScan(item.workspaceId, item.id);
  if (!scan) return failure("The scan is gone.", false);
  const url = new URL(item.url);
  try {
    await resolvePublic(url.hostname);
  } catch (error) {
    return failure(errorText(error), !(error instanceof HostError));
  }
  const body = JSON.stringify({ type: "file.scanned", data: fileScanJson(scan) });
  const timestamp = Math.floor(Date.now() / MS_PER_SECOND);
  const headers: Readonly<Record<string, string>> = {
    "Content-Type": "application/json",
    "User-Agent": ALERT_USER_AGENT,
    "X-ScanLantern-Event": "file.scanned",
    "X-ScanLantern-Delivery": `${item.id}.${item.attempts + 1}`,
    "X-ScanLantern-Signature": signWebhook(await callbackSecret(item.workspaceId), timestamp, body),
  };
  try {
    const response = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    await response.body?.cancel();
    if (response.status >= HTTP_OK_MIN && response.status <= HTTP_OK_MAX) return { ok: true, error: null, retry: false };
    const clientError = response.status >= CLIENT_ERROR_MIN && response.status <= CLIENT_ERROR_MAX && response.status !== TOO_MANY_REQUESTS;
    return failure(`The receiver answered ${response.status}.`, !clientError);
  } catch (error) {
    return failure(errorText(error));
  }
}

function statusAfter(outcome: Outcome, giveUp: boolean): "sent" | "failed" | "queued" {
  if (outcome.ok) return "sent";
  return giveUp ? "failed" : "queued";
}

async function record(item: Claimed, outcome: Outcome): Promise<void> {
  const attempts = item.attempts + 1;
  const giveUp = !outcome.ok && (!outcome.retry || attempts >= MAX_ATTEMPTS);
  const status = statusAfter(outcome, giveUp);
  await sql`
    update file_scans set callback_status = ${status}, callback_attempts = ${attempts}, callback_error = ${outcome.error},
      callback_next_at = now() + make_interval(mins => ${BACKOFF_BASE ** attempts})
    where id = ${item.id}`;
  log(`file callback ${item.id} ${status}${outcome.error ? `: ${outcome.error}` : ""}`);
}

async function claim(): Promise<readonly Claimed[]> {
  await sql`update file_scans set callback_status = 'queued' where callback_status = 'sending' and callback_next_at < now() - make_interval(mins => ${STUCK_MINUTES})`;
  const rows = await sql`
    update file_scans set callback_status = 'sending', callback_next_at = now()
    where id in (
      select id from file_scans where callback_status = 'queued' and callback_next_at <= now()
      order by callback_next_at limit ${BATCH} for update skip locked)
    returning id, workspace_id, callback_url, callback_attempts`;
  return rows.map((row) => ({ id: String(row.id), workspaceId: String(row.workspace_id), url: String(row.callback_url), attempts: Number(row.callback_attempts) }));
}

/** One pass: send due callbacks. True when it sent any. */
export async function fileCallbackTick(): Promise<boolean> {
  const due = await claim();
  await Promise.all(due.map(async (item) => record(item, await send(item).catch((error: unknown) => failure(errorText(error))))));
  return due.length > 0;
}

/** Closes scans the web app stopped on (a restart mid-scan), and drops results older than 90 days. */
export async function fileHousekeeping(): Promise<void> {
  const stale = await sql`
    update file_scans set status = 'failed', error = 'The scan was cut off. Send the file again.', finished_at = now(),
      callback_status = case when callback_url is null then null else 'queued' end, callback_next_at = now()
    where status in ('queued', 'scanning') and created_at < now() - make_interval(mins => ${STALE_MINUTES})
    returning id`;
  if (stale.length) log(`closed ${stale.length} cut-off file scans`);
  await sql`delete from file_scans where created_at < now() - make_interval(days => ${KEEP_DAYS})`;
}

// ---------- Known bad hashes ----------

// Pulls each quoted CSV field. Matches "abc" and "" in `"abc", ""`; skips the commas and spaces between.
// Try it: https://regex101.com/?regex=%22(%5B%5E%22%5D*)%22&testString=%222026-01-01%22%2C%20%22ab12%22%2C%20%22%22
const QUOTED_FIELD = /"([^"]*)"/g;
// A SHA-256 in hex. Matches "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"; rejects "e3b0" and "xyz".
// Try it: https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24&testString=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
const SHA256 = /^[0-9a-f]{64}$/;

/** Reads MalwareBazaar's CSV export: the SHA-256 and the malware family of each file. */
export function parseBazaarCsv(text: string): readonly { readonly sha256: string; readonly name: string }[] {
  return text
    .split("\n")
    .filter((line) => line.startsWith("\""))
    .map((line) => [...line.matchAll(QUOTED_FIELD)].map((match) => match[1]))
    .filter((fields) => SHA256.test(fields[1] ?? ""))
    .map((fields) => {
      const signature = fields[SIGNATURE_FIELD] ?? "";
      return { sha256: fields[1], name: signature && signature !== "n/a" ? signature : "Known malware" };
    });
}

let lastHashSync = 0;

/** Once an hour, adds MalwareBazaar's newest known bad hashes. Needs ABUSE_CH_KEY (free at auth.abuse.ch). */
export async function badHashTick(): Promise<void> {
  const key = process.env.ABUSE_CH_KEY ?? "";
  if (!key || Date.now() - lastHashSync < HASH_EVERY_MS) return;
  lastHashSync = Date.now();
  const response = await fetch(`${EXPORT_URL}/${encodeURIComponent(key)}/recent.csv`, { signal: AbortSignal.timeout(HASH_TIMEOUT_MS) });
  if (!response.ok) {
    log(`bad hash list: MalwareBazaar answered ${response.status}`);
    return;
  }
  const rows = parseBazaarCsv(await response.text());
  const batches = Array.from({ length: Math.ceil(rows.length / HASH_BATCH) }, (_, index) => rows.slice(index * HASH_BATCH, (index + 1) * HASH_BATCH));
  await batches.reduce<Promise<void>>(async (previous, batch) => {
    await previous;
    await sql`
      insert into bad_hashes (sha256, name, source)
      select * from unnest(${batch.map((row) => row.sha256)}::text[], ${batch.map((row) => row.name.slice(0, MAX_ERROR))}::text[], ${batch.map(() => HASH_SOURCE)}::text[])
      on conflict (sha256) do nothing`;
  }, Promise.resolve());
  log(`bad hash list: checked ${rows.length} recent hashes`);
}
