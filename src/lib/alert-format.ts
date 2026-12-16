// Turns an alert event into an email, a Slack message, a Teams card or a webhook body. Pure functions, so they are easy to test.
import { createHmac } from "node:crypto";
import { MAX_ALERT_ITEMS, type AlertEvent, type AlertItem, type ChannelKind } from "./alert-types";
import type { EmailBrand, Message } from "./email";
import { SEVERITY_LABEL } from "./findings";

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The one-line summary: the email subject, the Slack header, the Teams title. */
export function headline(event: AlertEvent, product = "ScanLantern"): string {
  const host = event.host ?? "your target";
  const count = event.items.length;
  const lines: Readonly<Record<AlertEvent["type"], string>> = {
    "finding.new": `${plural(count, "new problem")} on ${host}`,
    "finding.fixed": `${plural(count, "problem")} fixed on ${host}`,
    "scan.failed": `A scan of ${host} failed`,
    "subdomain.new": `${plural(count, "new subdomain")} under ${host}`,
    test: `Test alert from ${product}`,
  };
  return lines[event.type];
}

function intro(event: AlertEvent): string {
  const host = event.host ?? "your target";
  const lines: Readonly<Record<AlertEvent["type"], string>> = {
    "finding.new": `The latest scan of ${host} found these. Each one comes with plain steps to fix it.`,
    "finding.fixed": `The latest scan of ${host} no longer sees these. Nice work.`,
    "scan.failed": event.note ?? `The scan of ${host} couldn't finish.`,
    "subdomain.new": `These names showed up for the first time and point to a live address. If you don't know one of them, find out who set it up.`,
    test: "This is a test. If you can read it, alerts to this channel work.",
  };
  return lines[event.type];
}

const ACTION_LABEL: Readonly<Record<AlertEvent["type"], string>> = {
  "finding.new": "See how to fix them",
  "finding.fixed": "See your findings",
  "scan.failed": "See the scan",
  "subdomain.new": "See the subdomains",
  test: "Open the alerts page",
};

/** One item as plain text, like "High: Old OpenSSH (example.com)". */
export function itemText(item: AlertItem): string {
  const severity = item.severity ? `${SEVERITY_LABEL[item.severity]}: ` : "";
  return `${severity}${item.title}${item.detail ? ` (${item.detail})` : ""}`;
}

const shown = (event: AlertEvent): readonly AlertItem[] => event.items.slice(0, MAX_ALERT_ITEMS);
const moreText = (event: AlertEvent): string | null => (event.items.length > MAX_ALERT_ITEMS ? `and ${event.items.length - MAX_ALERT_ITEMS} more` : null);

// ---------- Email ----------

export function toEmail(event: AlertEvent, to: string, brand?: EmailBrand): Message {
  const title = headline(event, brand?.name);
  const more = moreText(event);
  return {
    to,
    subject: title,
    heading: title,
    lines: [intro(event), ...shown(event).map((item) => `- ${itemText(item)}`), ...(more ? [`- ${more}`] : [])],
    action: { label: ACTION_LABEL[event.type], url: event.url },
    footnote: `You get this email because ${to} is an alert channel in ${brand?.name ?? "ScanLantern"}.`,
    brand,
  };
}

// ---------- Slack ----------

const SLACK_HEADER_MAX = 150;
const SLACK_TEXT_MAX = 2900;
const SLACK_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
/** Slack reads &, < and > as markup, so they are escaped. */
export const slackEscape = (text: string): string => [...text].map((char) => SLACK_ESCAPES[char] ?? char).join("");

const slackItem = (item: AlertItem): string => {
  const severity = item.severity ? `*${SEVERITY_LABEL[item.severity]}* ` : "";
  return `• ${severity}${slackEscape(item.title)}${item.detail ? ` _(${slackEscape(item.detail)})_` : ""}`;
};

export function toSlack(event: AlertEvent): Record<string, unknown> {
  const title = headline(event);
  const more = moreText(event);
  const list = [...shown(event).map(slackItem), ...(more ? [`• ${more}`] : [])].join("\n").slice(0, SLACK_TEXT_MAX);
  return {
    text: title,
    blocks: [
      { type: "header", text: { type: "plain_text", text: title.slice(0, SLACK_HEADER_MAX) } },
      { type: "section", text: { type: "mrkdwn", text: slackEscape(intro(event)) } },
      ...(list ? [{ type: "section", text: { type: "mrkdwn", text: list } }] : []),
      { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: ACTION_LABEL[event.type] }, url: event.url }] },
    ],
  };
}

// ---------- Microsoft Teams (Workflows webhook with an Adaptive Card) ----------

export function toTeams(event: AlertEvent): Record<string, unknown> {
  const more = moreText(event);
  const list = [...shown(event).map((item) => `- ${itemText(item)}`), ...(more ? [`- ${more}`] : [])].join("\n");
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            { type: "TextBlock", text: headline(event), size: "Medium", weight: "Bolder", wrap: true },
            { type: "TextBlock", text: intro(event), wrap: true },
            ...(list ? [{ type: "TextBlock", text: list, wrap: true }] : []),
          ],
          actions: [{ type: "Action.OpenUrl", title: ACTION_LABEL[event.type], url: event.url }],
        },
      },
    ],
  };
}

// ---------- Webhooks ----------

/** The JSON a webhook gets. `id` is the delivery id: the same on every retry, so receivers can skip repeats. */
export function toWebhook(event: AlertEvent, deliveryId: string, workspaceId: string): Record<string, unknown> {
  return {
    id: deliveryId,
    type: event.type,
    created_at: event.at,
    workspace_id: workspaceId,
    data: { target_id: event.targetId, host: event.host, items: event.items, url: event.url, note: event.note },
  };
}

/** HMAC-SHA256 of "timestamp.body" with the channel's secret, in hex. Sent as "t=<timestamp>,v1=<hex>". */
export function signWebhook(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

/** The request body for a channel. Email isn't sent over HTTP, so it has none. */
export function bodyFor(kind: Exclude<ChannelKind, "email">, event: AlertEvent, deliveryId: string, workspaceId: string): string {
  const shapes: Readonly<Record<Exclude<ChannelKind, "email">, () => Record<string, unknown>>> = {
    slack: () => toSlack(event),
    teams: () => toTeams(event),
    webhook: () => toWebhook(event, deliveryId, workspaceId),
  };
  return JSON.stringify(shapes[kind]());
}

// ---------- URL checks ----------

const SLACK_HOST = "hooks.slack.com";
const MAX_URL = 2000;

export type UrlCheck = { readonly ok: true; readonly url: string; readonly host: string } | { readonly ok: false; readonly error: string };

/** Checks a Slack, Teams or webhook URL before it is saved: HTTPS only, no passwords in it, and Slack URLs must be Slack's. */
export function checkHookUrl(kind: Exclude<ChannelKind, "email">, input: string): UrlCheck {
  const text = input.trim();
  if (!text || text.length > MAX_URL) return { ok: false, error: "Paste the full webhook URL." };
  const parsed = URL.canParse(text) ? new URL(text) : null;
  if (!parsed || parsed.protocol !== "https:") return { ok: false, error: "The URL must start with https://." };
  if (parsed.username || parsed.password) return { ok: false, error: "Leave the user name and password out of the URL." };
  if (kind === "slack" && (parsed.hostname !== SLACK_HOST || !parsed.pathname.startsWith("/services/"))) {
    return { ok: false, error: "Use a Slack incoming webhook URL. It starts with https://hooks.slack.com/services/." };
  }
  return { ok: true, url: parsed.toString(), host: parsed.hostname };
}
