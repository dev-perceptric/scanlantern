// Sends queued alerts: email, Slack, Microsoft Teams and signed webhooks. Failed sends retry with a growing wait.
import { decrypt } from "../src/lib/crypto";
import { sql } from "../src/lib/db";
import { sendMessage, type EmailBrand } from "../src/lib/email";
import { HostError, resolvePublic } from "../src/lib/net";
import { brandFor } from "../src/lib/reports";
import { ALERT_USER_AGENT } from "../src/lib/scanner-info";
import { bodyFor, signWebhook, toEmail } from "../src/lib/alert-format";
import { isChannelKind, type AlertEvent, type ChannelKind } from "../src/lib/alert-types";

const SEND_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 5;
const BATCH = 10;
const MAX_ERROR = 300;
const STUCK_MINUTES = 5;
const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 299;
const CLIENT_ERROR_MIN = 400;
const CLIENT_ERROR_MAX = 499;
const TOO_MANY_REQUESTS = 429;
const MS_PER_SECOND = 1000;

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

interface Claimed {
  readonly id: string;
  readonly workspaceId: string;
  readonly attempts: number;
  readonly event: AlertEvent;
  readonly kind: ChannelKind;
  readonly address: string | null;
  readonly urlSealed: string | null;
  readonly secretSealed: string | null;
  readonly channelId: string;
}

/** What one send did. `retry` is false when trying again can't help, like a 404 from a deleted webhook. */
interface Outcome {
  readonly ok: boolean;
  readonly code: number | null;
  readonly error: string | null;
  readonly retry: boolean;
}

const success = (code: number | null): Outcome => ({ ok: true, code, error: null, retry: false });
const failure = (error: string, code: number | null = null, retry = true): Outcome => ({ ok: false, code, error: error.slice(0, MAX_ERROR), retry });

async function sendEmailAlert(item: Claimed): Promise<Outcome> {
  if (!item.address) return failure("This channel has no email address.", null, false);
  const brand = await brandFor(item.workspaceId);
  const emailBrand: EmailBrand | undefined = brand.whiteLabel ? { name: brand.company, color: brand.color, hideUs: brand.hideUs } : undefined;
  const sent = await sendMessage(toEmail(item.event, item.address, emailBrand));
  return sent ? success(null) : failure("The email service didn't accept it.");
}

const errorText = (error: unknown): string => {
  if (error instanceof Error && error.name === "TimeoutError") return `No answer within ${SEND_TIMEOUT_MS / MS_PER_SECOND} seconds.`;
  return error instanceof Error ? error.message : String(error);
};

/** Posts the alert. The host is checked again right before sending, in case its address changed to a private one. */
async function sendHttpAlert(item: Claimed, kind: Exclude<ChannelKind, "email">): Promise<Outcome> {
  if (!item.urlSealed) return failure("This channel has no URL.", null, false);
  const url = new URL(decrypt(item.urlSealed));
  try {
    await resolvePublic(url.hostname);
  } catch (error) {
    return failure(errorText(error), null, !(error instanceof HostError));
  }
  const body = bodyFor(kind, item.event, item.id, item.workspaceId);
  const timestamp = Math.floor(Date.now() / MS_PER_SECOND);
  const signature: Readonly<Record<string, string>> = kind === "webhook" && item.secretSealed ? { "X-ScanLantern-Signature": signWebhook(decrypt(item.secretSealed), timestamp, body) } : {};
  const headers: Readonly<Record<string, string>> = {
    "Content-Type": "application/json",
    "User-Agent": ALERT_USER_AGENT,
    "X-ScanLantern-Event": item.event.type,
    "X-ScanLantern-Delivery": item.id,
    ...signature,
  };
  try {
    const response = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    await response.body?.cancel();
    if (response.status >= HTTP_OK_MIN && response.status <= HTTP_OK_MAX) return success(response.status);
    const clientError = response.status >= CLIENT_ERROR_MIN && response.status <= CLIENT_ERROR_MAX && response.status !== TOO_MANY_REQUESTS;
    return failure(`The receiver answered ${response.status}${response.statusText ? ` ${response.statusText}` : ""}.`, response.status, !clientError);
  } catch (error) {
    return failure(errorText(error));
  }
}

const deliver = (item: Claimed): Promise<Outcome> => (item.kind === "email" ? sendEmailAlert(item) : sendHttpAlert(item, item.kind));

/** Wait before the next try: 2, 4, 8, then 16 minutes. */
const BACKOFF_BASE = 2;
const backoffMinutes = (attempts: number): number => BACKOFF_BASE ** attempts;

function statusAfter(outcome: Outcome, giveUp: boolean): "sent" | "failed" | "queued" {
  if (outcome.ok) return "sent";
  return giveUp ? "failed" : "queued";
}

async function record(item: Claimed, outcome: Outcome): Promise<void> {
  const attempts = item.attempts + 1;
  const giveUp = !outcome.ok && (!outcome.retry || attempts >= MAX_ATTEMPTS);
  const status = statusAfter(outcome, giveUp);
  await sql`
    update alert_deliveries set status = ${status}, attempts = ${attempts}, response_code = ${outcome.code}, error = ${outcome.error},
      sent_at = ${outcome.ok ? new Date() : null}, next_attempt_at = now() + make_interval(mins => ${backoffMinutes(attempts)})
    where id = ${item.id}`;
  if (outcome.ok || giveUp) {
    await sql`update alert_channels set last_status = ${outcome.ok ? "sent" : "failed"}, last_error = ${outcome.error}, last_sent_at = now() where id = ${item.channelId}`;
  }
  log(`alert ${item.id} ${item.kind} ${status}${outcome.error ? `: ${outcome.error}` : ""}`);
}

async function claim(): Promise<readonly Claimed[]> {
  await sql`update alert_deliveries set status = 'queued' where status = 'sending' and next_attempt_at < now() - make_interval(mins => ${STUCK_MINUTES})`;
  const rows = await sql`
    update alert_deliveries d set status = 'sending', next_attempt_at = now()
    from alert_channels c
    where c.id = d.channel_id and d.id in (
      select id from alert_deliveries where status = 'queued' and next_attempt_at <= now() order by next_attempt_at limit ${BATCH} for update skip locked)
    returning d.id, d.workspace_id, d.attempts, d.payload, d.channel_id, c.kind, c.address, c.url_sealed, c.secret_sealed`;
  return rows
    .filter((row) => isChannelKind(String(row.kind)))
    .map((row) => ({
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      attempts: Number(row.attempts),
      event: row.payload as AlertEvent, // written by notify() from an AlertEvent
      kind: row.kind as ChannelKind, // checked by the filter above
      address: row.address ? String(row.address) : null,
      urlSealed: row.url_sealed ? String(row.url_sealed) : null,
      secretSealed: row.secret_sealed ? String(row.secret_sealed) : null,
      channelId: String(row.channel_id),
    }));
}

/** One pass: send up to a batch of due alerts. True when it sent any, so the lane goes again at once. */
export async function alertTick(): Promise<boolean> {
  const items = await claim();
  await Promise.all(items.map(async (item) => record(item, await deliver(item).catch((error: unknown) => failure(errorText(error))))));
  return items.length > 0;
}
