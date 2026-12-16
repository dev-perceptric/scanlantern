import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BellRing, CodeXml, History, KeyRound, Mail, MessageSquareText, Pause, Play, Plus, Send, Trash2, Users, Webhook, type LucideIcon } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { AlertKindFields } from "@/components/app/AlertKindFields";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, Notice, SectionTitle, buttonClass, inputClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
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

function ChannelCard({ channel, secret, editable }: { readonly channel: AlertChannel; readonly secret: string | undefined; readonly editable: boolean }): ReactNode {
  const Icon = KIND_ICON[channel.kind];
  const findingEvents = channel.events.some((event) => event === "finding.new" || event === "finding.fixed");
  return (
    <li className={`flex flex-col gap-4 p-5 lg:flex-row lg:items-start ${panelClass} ${channel.enabled ? "" : "opacity-70"}`}>
      <Icon size={20} aria-hidden="true" className="mt-0.5 hidden shrink-0 text-lamp lg:block" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-fg-1">{channel.name}</span>
          <ChannelState channel={channel} />
        </p>
        <p className="mt-1 text-sm text-fg-3">
          {CHANNEL_LABEL[channel.kind]} to <span className="font-mono text-fg-2">{channel.destination}</span>
        </p>
        <p className="mt-2 flex flex-wrap gap-1.5">
          {channel.events.map((event) => (
            <span key={event} className="sl-chip">{EVENT_LABEL[event]}</span>
          ))}
        </p>
        <p className="mt-2 text-sm text-fg-4">
          {findingEvents ? `Problems rated ${SEVERITY_LABEL[channel.minSeverity].toLowerCase()} and up` : "All severities"}
          {channel.tag ? `, only targets tagged ${channel.tag}` : ", all targets"}.
          {channel.lastSentAt ? ` Last try ${timeAgo(channel.lastSentAt)}.` : ""}
        </p>
        {channel.lastStatus === "failed" && channel.lastError ? <p className="mt-1 text-sm text-critical">{channel.lastError}</p> : null}
        {editable && secret ? (
          <details className="mt-3 text-sm">
            <summary className="flex cursor-pointer items-center gap-1.5 text-fg-2"><KeyRound size={14} aria-hidden="true" />Signing secret</summary>
            <input readOnly value={secret} aria-label="Signing secret" className={`${inputClass} mt-2 font-mono text-sm`} />
          </details>
        ) : null}
      </div>
      {editable ? (
        <div className="flex flex-wrap gap-2">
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
        </div>
      ) : null}
    </li>
  );
}

function AddChannel({ allowed, tags }: { readonly allowed: readonly ChannelKind[]; readonly tags: readonly string[] }): ReactNode {
  return (
    <form action={createChannel} className={`space-y-5 p-5 ${panelClass}`}>
      <AlertKindFields allowed={allowed} />
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-fg-2">Tell me when</legend>
        <div className="grid gap-2 sm:grid-cols-2">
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
    <section id="webhooks" className="mb-12">
      <SectionTitle icon={CodeXml}>Webhook format</SectionTitle>
      <div className={`space-y-4 p-5 text-sm text-fg-2 ${panelClass}`}>
        <p>
          Each alert is one HTTPS POST with a JSON body. Headers: <code className="font-mono">X-ScanLantern-Event</code>, <code className="font-mono">X-ScanLantern-Delivery</code> and{" "}
          <code className="font-mono">X-ScanLantern-Signature: t=&lt;unix time&gt;,v1=&lt;hex&gt;</code>. The signature is an HMAC-SHA256 of the time, a dot, and the raw body, made with the channel&apos;s signing secret.
        </p>
        <p>Answer with any 2xx code within 10 seconds. Other answers and timeouts retry after 2, 4, 8 and 16 minutes. A 4xx answer other than 429 stops the retries.</p>
        <pre className="overflow-x-auto rounded-lg bg-bg-6 p-4 font-mono text-xs leading-relaxed text-fg-2">{SAMPLE_BODY}</pre>
        <pre className="overflow-x-auto rounded-lg bg-bg-6 p-4 font-mono text-xs leading-relaxed text-fg-2">{VERIFY_CODE}</pre>
      </div>
    </section>
  );
}

function Deliveries({ deliveries }: { readonly deliveries: readonly Delivery[] }): ReactNode {
  if (!deliveries.length) return <p className={`p-5 text-fg-3 ${panelClass}`}>Nothing sent yet. Press Send test on a channel to try it.</p>;
  return (
    <ul className={rowsClass}>
      {deliveries.map((delivery) => {
        const Icon = KIND_ICON[delivery.channelKind];
        return (
          <li key={delivery.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
            <span className={`${chipFor(delivery).className} sm:w-20 sm:justify-center`}>{chipFor(delivery).label}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-semibold text-fg-1">
                <Icon size={14} aria-hidden="true" className="text-fg-4" />
                {eventLabel(delivery.event)} to {delivery.channelName}
              </span>
              <span className="block text-sm text-fg-4">
                {delivery.summary || "No details"}
                {delivery.attempts > 1 ? `. ${delivery.attempts} tries` : ""}
                {delivery.error ? `. ${delivery.error}` : ""}
              </span>
            </span>
            <span className="text-sm text-fg-4 sm:w-28 sm:text-right">{timeAgo(delivery.createdAt)}</span>
          </li>
        );
      })}
    </ul>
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
        Get told the moment something changes: by email, in Slack or Teams, or at your own webhook. Each channel picks its events, its lowest severity and, if you like, one tag.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />

      <section id="channels" className="mb-12">
        <SectionTitle icon={BellRing}>Channels</SectionTitle>
        {channels.length ? (
          <ul className="space-y-3">
            {channels.map((channel) => (
              <ChannelCard key={channel.id} channel={channel} secret={secrets.get(channel.id)} editable={editable} />
            ))}
          </ul>
        ) : (
          <p className={`p-5 text-fg-3 ${panelClass}`}>No alert channels. Nothing tells you when a scan finds a problem until you add one.</p>
        )}
        {editable && room ? (
          <div className="mt-6">
            <h3 className="mb-3 font-bold text-fg-1">Add a channel</h3>
            <AddChannel allowed={plan.alertKinds} tags={tags} />
          </div>
        ) : null}
        {editable && !room ? (
          <div className="mt-6">
            <Notice kind="lamp">Your plan keeps up to {plan.alertChannels} alert channels. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
          </div>
        ) : null}
      </section>

      <section id="sends" className="mb-12">
        <SectionTitle icon={History}>Recent sends</SectionTitle>
        <Deliveries deliveries={deliveries} />
      </section>

      {plan.alertKinds.includes("webhook") || channels.some((channel) => channel.kind === "webhook") ? <WebhookDocs /> : null}
    </>
  );
}
