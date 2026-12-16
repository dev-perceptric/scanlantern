// Alert kinds, events and the event shape. No database or network code here, so the formats and tests can use it alone.
import { SEVERITIES, type Severity } from "./findings";

export const CHANNEL_KINDS = ["email", "slack", "teams", "webhook"] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export const isChannelKind = (value: string): value is ChannelKind => CHANNEL_KINDS.some((kind) => kind === value);

export const CHANNEL_LABEL: Readonly<Record<ChannelKind, string>> = { email: "Email", slack: "Slack", teams: "Microsoft Teams", webhook: "Webhook" };

export const ALERT_EVENTS = ["finding.new", "finding.fixed", "scan.failed", "subdomain.new"] as const;
export type AlertEventType = (typeof ALERT_EVENTS)[number];
export const isAlertEvent = (value: string): value is AlertEventType => ALERT_EVENTS.some((event) => event === value);

export const EVENT_LABEL: Readonly<Record<AlertEventType | "test", string>> = {
  "finding.new": "New problems",
  "finding.fixed": "Problems fixed",
  "scan.failed": "Scan failed",
  "subdomain.new": "New subdomains",
  test: "Test",
};

export const EVENT_HINT: Readonly<Record<AlertEventType, string>> = {
  "finding.new": "A scan finds a problem, or one comes back after a fix.",
  "finding.fixed": "A scan no longer sees a problem.",
  "scan.failed": "A scan can't finish, for example when the host is down.",
  "subdomain.new": "A new live name shows up under one of your domains.",
};

/** One line of an alert: a finding or a subdomain. */
export interface AlertItem {
  readonly severity: Severity | null;
  readonly title: string;
  readonly detail: string | null;
  readonly url: string | null;
}

/** What happened, before it is shaped for a channel. Stored as the delivery's payload. */
export interface AlertEvent {
  readonly type: AlertEventType | "test";
  readonly targetId: string | null;
  readonly host: string | null;
  /** The target's tags, for channels that only want some targets. */
  readonly tags: readonly string[];
  readonly items: readonly AlertItem[];
  /** Where to see more in the app. */
  readonly url: string;
  /** For failed scans: the reason. */
  readonly note: string | null;
  readonly at: string;
}

export const MAX_ALERT_ITEMS = 20;

const rank = (severity: Severity): number => SEVERITIES.indexOf(severity);

/** True when the item is at or above the channel's lowest severity. Items without a severity always pass. */
export const meetsSeverity = (item: AlertItem, minimum: Severity): boolean => item.severity === null || rank(item.severity) <= rank(minimum);

/** The event as one channel should get it: only items at its severity, or null when nothing is left to say. */
export function forChannel(event: AlertEvent, channel: { readonly minSeverity: Severity; readonly tag: string | null; readonly events: readonly string[] }): AlertEvent | null {
  if (event.type !== "test" && !channel.events.includes(event.type)) return null;
  if (channel.tag && event.type !== "test" && !event.tags.some((tag) => tag.toLowerCase() === channel.tag?.toLowerCase())) return null;
  const items = event.items.filter((item) => meetsSeverity(item, channel.minSeverity));
  const needsItems = event.type === "finding.new" || event.type === "finding.fixed" || event.type === "subdomain.new";
  if (needsItems && !items.length) return null;
  return { ...event, items };
}
