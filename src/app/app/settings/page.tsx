import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Building2, CreditCard, KeyRound, Mail, Save, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { Field, IconTile, SectionTitle, buttonClass, inputClass, panelClass } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { twoFactorQr } from "@/lib/totp";
import { confirmTwoFactor, disableTwoFactor, saveSettings, startTwoFactor } from "../actions";

export const metadata: Metadata = { title: "Settings" };

const QR_SIZE = 180;

const OK_TEXT: Readonly<Record<string, string>> = {
  saved: "Settings saved.",
  "2fa": "Two-step login is on. You'll need your authenticator app each time you log in.",
  "2fa_off": "Two-step login is off.",
};

async function TwoFactor({ userId, email, setup }: { readonly userId: string; readonly email: string; readonly setup: boolean }): Promise<ReactNode> {
  const [row] = await sql`select totp_secret, totp_enabled from users where id = ${userId}`;
  if (row.totp_enabled) {
    return (
      <form action={disableTwoFactor} className="space-y-3">
        <p className="flex items-center gap-3 text-fg-2">
          <IconTile icon={ShieldCheck} tone="ok" size="s" />
          Two-step login is on.
        </p>
        <button type="submit" className={buttonClass("danger")}>
          <ShieldOff aria-hidden="true" />
          Turn off two-step login
        </button>
      </form>
    );
  }
  if (setup && row.totp_secret) {
    const { qr, secret } = await twoFactorQr(email, row.totp_secret);
    return (
      <div className="space-y-4">
        <p className="text-fg-2">Scan this code with an authenticator app like Google Authenticator, 1Password, or Authy. Then type the 6-digit code it shows.</p>
        <Image src={qr} alt="QR code for your authenticator app" width={QR_SIZE} height={QR_SIZE} unoptimized className="rounded-md bg-white p-2" />
        <p className="text-sm text-fg-4">
          <KeyRound size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />
          Can't scan it? Type this key instead: <code className="sl-code select-all break-all">{secret}</code>
        </p>
        <form action={confirmTwoFactor} className="flex max-w-xs gap-2">
          <input name="code" inputMode="numeric" autoComplete="one-time-code" required placeholder="123456" aria-label="6-digit code" className={`${inputClass} font-mono [font-variation-settings:normal]`} />
          <button type="submit" className={buttonClass("primary")}>
            <ShieldCheck aria-hidden="true" />
            Turn on
          </button>
        </form>
      </div>
    );
  }
  return (
    <form action={startTwoFactor} className="space-y-3">
      <p className="text-fg-2">Protect your account with a code from your phone when you log in.</p>
      <button type="submit" className={buttonClass("shade")}>
        <Smartphone aria-hidden="true" />
        Set up two-step login
      </button>
    </form>
  );
}

export default async function SettingsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  const query = await searchParams;
  const plan = planFor(workspace.plan);
  return (
    <>
      <PageTitle title="Settings" icon={PAGE_ICON.settings} />
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      <div className="grid max-w-2xl gap-8">
        <section className={`p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={Building2}>Workspace</SectionTitle>
          <form action={saveSettings} className="mt-2 space-y-5">
            <Field label="Name">
              <input name="name" defaultValue={workspace.name} required className={inputClass} />
            </Field>
            <Field label="Send alerts to" hint="We email this address when a scan finds a new high or critical problem.">
              <input name="alertEmail" type="email" defaultValue={workspace.alertEmail ?? ""} className={inputClass} />
            </Field>
            <button type="submit" className={buttonClass("primary")}>
              <Save aria-hidden="true" />
              Save
            </button>
          </form>
        </section>
        <section className={`p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={CreditCard}>Plan</SectionTitle>
          <p className="text-fg-2">
            You're on the {plan.name} plan: up to {plan.maxTargets} target{plan.maxTargets === 1 ? "" : "s"}.
          </p>
          <p className="mt-3 flex items-center gap-2 text-sm text-fg-4">
            <Mail size={15} aria-hidden="true" />
            Paid plans are coming soon. Email hello@scanlantern.com to upgrade now.</p>
        </section>
        <section className={`p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={ShieldCheck}>Two-step login</SectionTitle>
          <div className="mt-2">
            <TwoFactor userId={user.id} email={user.email} setup={param(query.setup) === "2fa"} />
          </div>
        </section>
      </div>
    </>
  );
}
