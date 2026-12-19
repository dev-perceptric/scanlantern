import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, BellRing, CircleDashed, Clock, CodeXml, Filter, History, Info, KeyRound, Mail, MessageSquareText, MoreHorizontal, Pause, Play, Plus, Radio, RotateCw, Send, Trash2, Users, Webhook, Zap, type LucideIcon } from "lucide-react";
import { Cell, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { AlertKindFields } from "@/components/app/AlertKindFields";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
import { ALERT_EVENTS, CHANNEL_LABEL, EVENT_HINT, EVENT_LABEL, isAlertEvent, type ChannelKind } from "@/lib/alert-types";
import { listChannels, listDeliveries, webhookSecrets, type AlertChannel, type Delivery } from "@/lib/alerts";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { planFor } from "@/lib/plans";
import { listTags } from "@/lib/queries";
import { createChannel, removeChannel, sendTest, toggleChannel } from "../alert-actions";

export const metadata: Metadata = { title: "Alerts" };

const OK_TEXT: Readonly<Record<string, string>> = {
  added: "Channel added. Send a test to make sure it works.",
  paused: "Channel paused. It gets nothing until you resume it.",
  resumed: "Channel resumed.",
  removed: "Channel removed.",
  tested: "Test sent. It shows under Recent sends in a few seconds.",
};

const KIND_ICON: Readonly<Record<ChannelKind, LucideIcon>> = { email: Mail, slack: MessageSquareText, teams: Users, webhook: Webhook };

const DELIVERY_CHIP: Readonly<Record<Delivery["status"], { readonly label: string; readonly className: string }>> = {
  queued: { label: "Waiting", className: "sl-chip" },
  sending: { label: "Sending", className: "sl-chip sl-chip--lamp" },
  sent: { label: "Sent", className: "sl-chip sl-chip--ok" },
  failed: { label: "Failed", className: "sl-chip sl-chip--critical" },
};

const RETRYING = { label: "Retrying", className: "sl-chip sl-chip--high" } as const;
const chipFor = (delivery: Delivery): { readonly label: string; readonly className: string } => (delivery.status === "queued" && delivery.attempts > 0 ? RETRYING : DELIVERY_CHIP[delivery.status]);

const eventLabel = (event: string): string => (isAlertEvent(event) || event === "test" ? EVENT_LABEL[event] : event);

function ChannelState({ channel }: { readonly channel: AlertChannel }): ReactNode {
  if (!channel.enabled) return <span className="sl-chip">Paused</span>;
  if (channel.lastStatus === "failed") return <span className="sl-chip sl-chip--critical">Last send failed</span>;
  if (channel.lastStatus === "sent") return <span className="sl-chip sl-chip--ok">Working</span>;
  return <span className="sl-chip sl-chip--lamp">Not used yet</span>;
}

const CHANNEL_COLUMNS: readonly Column[] = [
  { label: "Channel", icon: Radio },
  { label: "Status", icon: Activity, width: "150px" },
  { label: "Events", icon: Zap },
  { label: "Covers", icon: Filter, width: "190px" },
  { label: "Last try", icon: Clock, width: "110px" },
];
const ACTION_COLUMN: Column = { label: "Actions", icon: MoreHorizontal, align: "right", width: "290px" };

function ChannelRow({ channel, secret, editable }: { readonly channel: AlertChannel; readonly secret: string | undefined; readonly editable: boolean }): ReactNode {
  const findingEvents = channel.events.some((event) => event === "finding.new" || event === "finding.fixed");
  return (
    <tr className={channel.enabled ? undefined : "opacity-70"}>
      <TitleCell icon={KIND_ICON[channel.kind]} sub={channel.destination}>
        {channel.name}
        <span className="ml-2 text-[12px] font-normal text-fg-4">{CHANNEL_LABEL[channel.kind]}</span>
      </TitleCell>
      <Cell>
        <ChannelState channel={channel} />
        {channel.lastStatus === "failed" && channel.lastError ? <span className="mt-1 block text-xs text-critical">{channel.lastError}</span> : null}
      </Cell>
      <Cell>
        <span className="flex flex-wrap gap-1">
          {channel.events.map((event) => (
            <span key={event} className="sl-chip">{EVENT_LABEL[event]}</span>
          ))}
        </span>
      </Cell>
      <Cell muted>
        <span className="block">{findingEvents ? `${SEVERITY_LABEL[channel.minSeverity]} and up` : "All severities"}</span>
        <span className="block">{channel.tag ? `Tagged ${channel.tag}` : "All targets"}</span>
      </Cell>
      <Cell muted>{channel.lastSentAt ? timeAgo(channel.lastSentAt) : "Never"}</Cell>
      {editable ? (
        <Cell align="right">
          <span className="inline-flex flex-wrap justify-end gap-1.5">
            <form action={sendTest}>
              <input type="hidden" name="channelId" value={channel.id} />
              <button type="submit" className={buttonClass("shade")}><Send aria-hidden="true" />Send test</button>
            </form>
            <form action={toggleChannel}>
              <input type="hidden" name="channelId" value={channel.id} />
              <button type="submit" className={buttonClass("ghost")}>
                {channel.enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                {channel.enabled ? "Pause" : "Resume"}
              </button>
            </form>
            <form action={removeChannel}>
              <input type="hidden" name="channelId" value={channel.id} />
              <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Remove</button>
            </form>
          </span>
          {secret ? (
            <details className="mt-2 text-left text-sm">
              <summary className="flex cursor-pointer items-center justify-end gap-1.5 text-fg-2"><KeyRound size={14} aria-hidden="true" />Signing secret</summary>
              <input readOnly value={secret} aria-label="Signing secret" className={`${inputClass} mt-2 font-mono text-sm`} />
            </details>
          ) : null}
        </Cell>
      ) : null}
    </tr>
  );
}

function AddChannel({ allowed, tags }: { readonly allowed: readonly ChannelKind[]; readonly tags: readonly string[] }): ReactNode {
  return (
    <form action={createChannel} className={`space-y-5 p-5 ${panelClass}`}>
      <AlertKindFields allowed={allowed} />
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-fg-2">Tell me when</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ALERT_EVENTS.map((event) => (
            <label key={event} className="flex gap-2.5 rounded-lg border border-line px-3 py-2.5 has-[:checked]:border-lamp">
              <input type="checkbox" name="events" value={event} defaultChecked={event !== "finding.fixed"} className="mt-1 accent-lamp" />
              <span>
                <span className="block text-sm font-semibold text-fg-1">{EVENT_LABEL[event]}</span>
                <span className="block text-xs text-fg-4">{EVENT_HINT[event]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Lowest severity" hint="For new and fixed problems.">
          <select name="minSeverity" defaultValue="high" className={inputClass}>
            {SEVERITIES.map((severity) => (
              <option key={severity} value={severity}>{SEVERITY_LABEL[severity]} and up</option>
            ))}
          </select>
        </Field>
        <Field label="Only targets tagged" hint="Handy for one client per channel.">
          <select name="tag" defaultValue="" className={inputClass}>
            <option value="">All targets</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>
        </Field>
        <Field label="Name" hint="So you can tell channels apart.">
          <input name="name" maxLength={80} placeholder="#security" className={inputClass} />
        </Field>
      </div>
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Add channel
      </button>
    </form>
  );
}

const SAMPLE_BODY = `{
  "id": "6f1c…",            // delivery id, the same on retries
  "type": "finding.new",     // finding.new, finding.fixed, scan.failed, subdomain.new, test
  "created_at": "2026-12-16T15:04:05.000Z",
  "workspace_id": "2e7a…",
  "data": {
    "target_id": "9b2d…",
    "host": "example.com",
    "items": [{ "severity": "high", "title": "…", "detail": "example.com:443", "url": "https://scanlantern.com/app/findings/…" }],
    "url": "https://scanlantern.com/app/findings?target=9b2d…",
    "note": null
  }
}`;

const VERIFY_CODE = `// Node.js: check X-ScanLantern-Signature before trusting the body.
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((part) => part.split("=")));
  const expected = createHmac("sha256", secret).update(\`\${parts.t}.\${rawBody}\`).digest("hex");
  const given = Buffer.from(parts.v1 ?? "");
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  return fresh && given.length === expected.length && timingSafeEqual(Buffer.from(expected), given);
}`;

function WebhookDocs(): ReactNode {
  return (
    <Section id="webhooks" icon={CodeXml} title="Webhook format">
      <div className={`space-y-4 p-5 text-sm text-fg-2 ${panelClass}`}>
        <p>
          Each alert is one HTTPS POST with a JSON body. Headers: <code className="font-mono">X-ScanLantern-Event</code>, <code className="font-mono">X-ScanLantern-Delivery</code> and{" "}
          <code className="font-mono">X-ScanLantern-Signature: t=&lt;unix time&gt;,v1=&lt;hex&gt;</code>. The signature is an HMAC-SHA256 of the time, a dot, and the raw body, made with the channel&apos;s signing secret.
        </p>
        <p>Answer with any 2xx code within 10 seconds. Other answers and timeouts retry after 2, 4, 8 and 16 minutes. A 4xx answer other than 429 stops the retries.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <pre className="overflow-x-auto rounded-lg bg-bg-6 p-4 font-mono text-xs leading-relaxed text-fg-2">{SAMPLE_BODY}</pre>
          <pre className="overflow-x-auto rounded-lg bg-bg-6 p-4 font-mono text-xs leading-relaxed text-fg-2">{VERIFY_CODE}</pre>
        </div>
      </div>
    </Section>
  );
}

const DELIVERY_COLUMNS: readonly Column[] = [
  { label: "Status", icon: CircleDashed, width: "110px" },
  { label: "Sent", icon: Send },
  { label: "Details", icon: Info },
  { label: "Tries", icon: RotateCw, align: "right", width: "80px" },
  { label: "When", icon: Clock, width: "120px" },
];

function Deliveries({ deliveries }: { readonly deliveries: readonly Delivery[] }): ReactNode {
  return (
    <Sheet columns={DELIVERY_COLUMNS} label="Recent sends" minWidth="760px" empty={deliveries.length ? undefined : "Nothing sent yet. Press Send test on a channel to try it."}>
      {deliveries.map((delivery) => (
        <tr key={delivery.id}>
          <Cell>
            <span className={chipFor(delivery).className}>{chipFor(delivery).label}</span>
          </Cell>
          <TitleCell icon={KIND_ICON[delivery.channelKind]}>
            {eventLabel(delivery.event)} to {delivery.channelName}
          </TitleCell>
          <Cell muted>
            {delivery.summary || "No details"}
            {delivery.error ? <span className="block text-critical">{delivery.error}</span> : null}
          </Cell>
          <Cell num>{delivery.attempts}</Cell>
          <Cell muted>{timeAgo(delivery.createdAt)}</Cell>
        </tr>
      ))}
    </Sheet>
  );
}

export default async function AlertsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const editable = canEdit(workspace);
  const plan = planFor(workspace.plan);
  const [channels, deliveries, tags, secrets] = await Promise.all([
    listChannels(workspace.id),
    listDeliveries(workspace.id),
    listTags(workspace.id),
    editable ? webhookSecrets(workspace.id) : Promise.resolve(new Map<string, string>()),
  ]);
  const sending = deliveries.some((delivery) => delivery.status === "queued" || delivery.status === "sending");
  const room = channels.length < plan.alertChannels;
  return (
    <>
      {sending ? <AutoRefresh /> : null}
      <PageTitle title="Alerts" icon={PAGE_ICON.alerts}>
        Get told the moment something changes: by email, in Slack or Teams, or at your own webhook.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />

      <Section id="channels" icon={BellRing} title="Channels" meta={`${channels.length} of ${plan.alertChannels}`}>
        <Sheet
          columns={editable ? [...CHANNEL_COLUMNS, ACTION_COLUMN] : CHANNEL_COLUMNS}
          label="Alert channels"
          minWidth={editable ? "1080px" : "760px"}
          empty={channels.length ? undefined : "No alert channels. Nothing tells you when a scan finds a problem until you add one."}
        >
          {channels.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} secret={secrets.get(channel.id)} editable={editable} />
          ))}
        </Sheet>
      </Section>

      {editable && room ? (
        <div className="mt-8">
          <Section icon={Plus} title="Add a channel" meta="Pick its events, lowest severity and one tag">
            <AddChannel allowed={plan.alertKinds} tags={tags} />
          </Section>
        </div>
      ) : null}
      {editable && !room ? (
        <div className="mt-8">
          <Notice kind="lamp">Your plan keeps up to {plan.alertChannels} alert channels. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
        </div>
      ) : null}

      <div className="mt-8">
        <Section id="sends" icon={History} title="Recent sends">
          <Deliveries deliveries={deliveries} />
        </Section>
      </div>

      {plan.alertKinds.includes("webhook") || channels.some((channel) => channel.kind === "webhook") ? (
        <div className="mt-8">
          <WebhookDocs />
        </div>
      ) : null}
    </>
  );
}
