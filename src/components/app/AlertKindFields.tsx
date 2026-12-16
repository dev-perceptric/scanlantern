"use client";

import { useState, type ReactNode } from "react";
import { Lock, Mail, MessageSquareText, Users, Webhook, type LucideIcon } from "lucide-react";
import { CHANNEL_KINDS, CHANNEL_LABEL, type ChannelKind } from "@/lib/alert-types";
import { Field, inputClass } from "@/components/ui";

const KIND_ICON: Readonly<Record<ChannelKind, LucideIcon>> = { email: Mail, slack: MessageSquareText, teams: Users, webhook: Webhook };

const URL_HINT: Readonly<Record<Exclude<ChannelKind, "email">, { readonly placeholder: string; readonly hint: string }>> = {
  slack: {
    placeholder: "https://hooks.slack.com/services/…",
    hint: "In Slack, add the Incoming Webhooks app to a channel and paste its webhook URL here.",
  },
  teams: {
    placeholder: "https://…/workflows/…",
    hint: "In Teams, open the channel's Workflows, pick \"Post to a channel when a webhook request is received\", and paste the URL it gives you.",
  },
  webhook: {
    placeholder: "https://example.com/hooks/scanlantern",
    hint: "We POST JSON to this HTTPS URL and sign each request, so you can check it came from us.",
  },
};

/** Picks where alerts go and shows the one field that kind needs. */
export function AlertKindFields({ allowed }: { readonly allowed: readonly ChannelKind[] }): ReactNode {
  const [kind, setKind] = useState<ChannelKind>("email");
  return (
    <>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-fg-2">Send to</legend>
        <div className="grid gap-2 sm:grid-cols-4">
          {CHANNEL_KINDS.map((option) => {
            const Icon = allowed.includes(option) ? KIND_ICON[option] : Lock;
            const locked = !allowed.includes(option);
            return (
              <label
                key={option}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold has-[:checked]:border-lamp has-[:checked]:bg-lamp-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lamp ${locked ? "cursor-not-allowed border-line text-fg-5" : "border-line-strong text-fg-1"}`}
              >
                <input type="radio" name="kind" value={option} checked={kind === option} disabled={locked} onChange={() => setKind(option)} className="sr-only" />
                <Icon size={16} aria-hidden="true" />
                {CHANNEL_LABEL[option]}
              </label>
            );
          })}
        </div>
        {allowed.length < CHANNEL_KINDS.length ? <p className="mt-2 text-xs text-fg-4">Locked ones come with a bigger plan.</p> : null}
      </fieldset>
      {kind === "email" ? (
        <Field label="Email address">
          <input key="address" name="address" type="email" required placeholder="security@yourcompany.com" className={inputClass} />
        </Field>
      ) : (
        <Field label={`${CHANNEL_LABEL[kind]} webhook URL`} hint={URL_HINT[kind].hint}>
          <input key={kind} name="url" type="url" required placeholder={URL_HINT[kind].placeholder} autoComplete="off" className={`${inputClass} font-mono text-sm`} />
        </Field>
      )}
    </>
  );
}
