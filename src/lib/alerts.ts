// Alert channels and the outbox. notify() turns one event into a delivery per matching channel; the worker sends them.
import { decrypt } from "./crypto";
import { sql } from "./db";
import { appUrl } from "./email";
import { SEVERITIES, type Severity } from "./findings";
import { ALERT_EVENTS, forChannel, isChannelKind, type AlertEvent, type AlertEventType, type AlertItem, type ChannelKind } from "./alert-types";

export interface AlertChannel {
  readonly id: string;
  readonly kind: ChannelKind;
  readonly name: string;
  /** Email address, or the host the URL points at. Never the full URL: it holds a secret. */
  readonly destination: string;
  readonly events: readonly AlertEventType[];
  readonly minSeverity: Severity;
  readonly tag: string | null;
  readonly enabled: boolean;
  readonly lastStatus: "sent" | "failed" | null;
  readonly lastError: string | null;
  readonly lastSentAt: Date | null;
}

const severityOf = (value: unknown): Severity => SEVERITIES.find((severity) => severity === value) ?? "high";

const toChannel = (row: Record<string, unknown>): AlertChannel => ({
  id: String(row.id),
  kind: isChannelKind(String(row.kind)) ? (row.kind as ChannelKind) : "email", // narrowed by isChannelKind
  name: String(row.name),
  destination: String(row.address ?? row.url_host ?? ""),
  events: ALERT_EVENTS.filter((event) => Array.isArray(row.events) && row.events.includes(event)),
  minSeverity: severityOf(row.min_severity),
  tag: row.tag ? String(row.tag) : null,
  enabled: Boolean(row.enabled),
  lastStatus: row.last_status === "sent" || row.last_status === "failed" ? row.last_status : null,
  lastError: row.last_error ? String(row.last_error) : null,
  lastSentAt: row.last_sent_at instanceof Date ? row.last_sent_at : null,
});

export async function listChannels(workspaceId: string): Promise<readonly AlertChannel[]> {
  return (await sql`select * from alert_channels where workspace_id = ${workspaceId} order by created_at`).map(toChannel);
}

export async function countChannels(workspaceId: string): Promise<number> {
  const [row] = await sql`select count(*)::int as count from alert_channels where workspace_id = ${workspaceId}`;
  return Number(row?.count ?? 0);
}

/** Signing secrets of the workspace's webhooks, by channel id. Only for people who can edit. */
export async function webhookSecrets(workspaceId: string): Promise<ReadonlyMap<string, string>> {
  const rows = await sql`select id, secret_sealed from alert_channels where workspace_id = ${workspaceId} and secret_sealed is not null`;
  return new Map(rows.map((row) => [String(row.id), decrypt(String(row.secret_sealed))]));
}

/** Queues the event for every enabled channel that wants it. Returns how many deliveries were queued. */
export async function notify(workspaceId: string, event: AlertEvent): Promise<number> {
  const rows = await sql`select * from alert_channels where workspace_id = ${workspaceId} and enabled`;
  const queued = await Promise.all(rows.map(toChannel).map((channel) => queueDelivery(workspaceId, channel.id, forChannel(event, channel))));
  return queued.filter(Boolean).length;
}

/** Queues an event that is already shaped for the channel. Null means the channel skips it. */
export async function queueDelivery(workspaceId: string, channelId: string, event: AlertEvent | null): Promise<boolean> {
  if (!event) return false;
  await sql`insert into alert_deliveries (channel_id, workspace_id, event, payload) values (${channelId}, ${workspaceId}, ${event.type}, ${sql.json(event as unknown as Parameters<typeof sql.json>[0])})`; // AlertEvent is plain JSON data
  return true;
}

// ---------- Building events ----------

interface TargetInfo {
  readonly host: string;
  readonly tags: readonly string[];
}

async function targetInfo(targetId: string): Promise<TargetInfo> {
  const [row] = await sql`select host, tags from targets where id = ${targetId}`;
  return { host: String(row?.host ?? ""), tags: Array.isArray(row?.tags) ? row.tags.map(String) : [] };
}

/** An event about one target, with its host and tags filled in. */
export async function targetEvent(type: AlertEventType, targetId: string, items: readonly AlertItem[], path: string, note: string | null = null): Promise<AlertEvent> {
  const target = await targetInfo(targetId);
  return { type, targetId, host: target.host, tags: target.tags, items, url: appUrl(path), note, at: new Date().toISOString() };
}

export function testEvent(): AlertEvent {
  return {
    type: "test",
    targetId: null,
    host: "example.com",
    tags: [],
    items: [
      { severity: "high", title: "Example: an old web server version with known bugs", detail: "example.com:443", url: null },
      { severity: "medium", title: "Example: a missing security header", detail: "https://example.com/", url: null },
    ],
    url: appUrl("/app/alerts"),
    note: null,
    at: new Date().toISOString(),
  };
}

// ---------- The delivery log ----------

export interface Delivery {
  readonly id: string;
  readonly channelName: string;
  readonly channelKind: ChannelKind;
  readonly event: string;
  readonly summary: string;
  readonly status: "queued" | "sending" | "sent" | "failed";
  readonly attempts: number;
  readonly responseCode: number | null;
  readonly error: string | null;
  readonly createdAt: Date;
}

const DELIVERY_LIST_LIMIT = 30;
const DELIVERY_STATUSES = ["queued", "sending", "sent", "failed"] as const;

export async function listDeliveries(workspaceId: string): Promise<readonly Delivery[]> {
  const rows = await sql`
    select d.id, c.name, c.kind, d.event, d.payload->>'host' as host, jsonb_array_length(d.payload->'items') as items,
           d.status, d.attempts, d.response_code, d.error, d.created_at
    from alert_deliveries d join alert_channels c on c.id = d.channel_id
    where d.workspace_id = ${workspaceId} order by d.created_at desc limit ${DELIVERY_LIST_LIMIT}`;
  return rows.map((row) => ({
    id: String(row.id),
    channelName: String(row.name),
    channelKind: isChannelKind(String(row.kind)) ? (row.kind as ChannelKind) : "email", // narrowed by isChannelKind
    event: String(row.event),
    summary: [row.host, row.items ? `${Number(row.items)} item${Number(row.items) === 1 ? "" : "s"}` : null].filter(Boolean).join(", "),
    status: DELIVERY_STATUSES.find((status) => status === row.status) ?? "queued",
    attempts: Number(row.attempts),
    responseCode: row.response_code === null ? null : Number(row.response_code),
    error: row.error ? String(row.error) : null,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
  }));
}
