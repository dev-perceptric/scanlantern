import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Building2, CreditCard, KeyRound, Palette, Save, ShieldCheck, ShieldOff, Smartphone, Sparkles } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { ButtonLink, Field, IconTile, Notice, SectionTitle, buttonClass, inputClass, panelClass } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { twoFactorQr } from "@/lib/totp";
import { DEFAULT_COLOR, MAX_BRAND_NAME, MAX_FOOTER, brandFor, type Brand } from "@/lib/reports";
import { confirmTwoFactor, disableTwoFactor, saveSettings, startTwoFactor } from "../actions";
import { saveBranding } from "../report-actions";

export const metadata: Metadata = { title: "Settings" };

const QR_SIZE = 180;

const OK_TEXT: Readonly<Record<string, string>> = {
  saved: "Settings saved.",
  branding: "Branding saved. Reports and report emails use it from now on.",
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

interface BrandFields {
  readonly name: string;
  readonly color: string;
  readonly footer: string;
  readonly hideUs: boolean;
}

function Branding({ brand, fields, allowed, editable, inheritFrom }: { readonly brand: Brand; readonly fields: BrandFields; readonly allowed: boolean; readonly editable: boolean; readonly inheritFrom: string | null }): ReactNode {
  const off = !allowed || !editable;
  return (
    <section id="branding" className={`p-6 sm:p-8 ${panelClass}`}>
      <SectionTitle icon={Palette}>Report branding</SectionTitle>
      <p className="mb-5 text-fg-3">
        Put your own name, logo and color on reports, share links and report emails, so clients see your brand.
        {inheritFrom ? ` Anything left blank here uses the branding of ${inheritFrom}.` : ""}
      </p>
      {allowed ? null : (
        <div className="mb-5">
          <Notice kind="lamp">Your own branding comes with the MSP plan.</Notice>
        </div>
      )}
      <form action={saveBranding} className="space-y-5">
        <Field label="Company name" hint="Shown at the top of reports and as the email sender's name.">
          <input name="brandName" defaultValue={fields.name} maxLength={MAX_BRAND_NAME} disabled={off} placeholder="Northwind IT" className={inputClass} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
          <Field label="Color">
            <input type="color" name="brandColor" defaultValue={fields.color} disabled={off} className="h-11 w-20 cursor-pointer rounded-md bg-transparent" />
          </Field>
          <Field label="Logo" hint="PNG, JPEG or WebP, up to 256 KB. A wide logo on a clear background looks best.">
            <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" disabled={off} className={inputClass} />
          </Field>
        </div>
        {brand.logo ? (
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL of the checked upload */}
            <img src={brand.logo} alt="Your logo" className="h-10 max-w-40 rounded bg-white object-contain p-1" />
            <label className="flex items-center gap-2 text-sm text-fg-3">
              <input type="checkbox" name="removeLogo" value="yes" disabled={off} className="size-4" />
              Remove logo
            </label>
          </div>
        ) : null}
        <Field label="Footer" hint="A line at the bottom of each report, like your phone number or website.">
          <input name="brandFooter" defaultValue={fields.footer} maxLength={MAX_FOOTER} disabled={off} placeholder="Questions? Call Northwind IT at (555) 010-2000." className={inputClass} />
        </Field>
        <label className="flex items-start gap-3 text-fg-2">
          <input type="checkbox" name="hideUs" value="yes" defaultChecked={fields.hideUs} disabled={off} className="mt-1 size-4" />
          <span>
            Hide ScanLantern
            <span className="block text-sm text-fg-4">Leave our name and lantern off reports and report emails.</span>
          </span>
        </label>
        <button type="submit" disabled={off} className={buttonClass("primary")}>
          <Save aria-hidden="true" />
          Save branding
        </button>
      </form>
    </section>
  );
}

export default async function SettingsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  const query = await searchParams;
  const plan = planFor(workspace.plan);
  const [brand, [row]] = await Promise.all([brandFor(workspace.id), sql`select brand_name, brand_color, brand_footer, brand_hide_us from workspaces where id = ${workspace.id}`]);
  const fields: BrandFields = {
    name: String(row?.brand_name ?? ""),
    color: String(row?.brand_color ?? (workspace.parentId ? brand.color : DEFAULT_COLOR)),
    footer: String(row?.brand_footer ?? ""),
    hideUs: Boolean(row?.brand_hide_us),
  };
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
            <p className="text-sm text-fg-2">
              Alerts now live on their own page, where you can send them to email, Slack, Teams or a webhook.{" "}
              <a href="/app/alerts" className="sl-link">
                Set up alerts
              </a>
            </p>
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
          <div className="mt-4">
            <ButtonLink href="/app/billing" kind="shade" icon={Sparkles}>
              Change plan
            </ButtonLink>
          </div>
        </section>
        <Branding brand={brand} fields={fields} allowed={plan.whiteLabel} editable={canEdit(workspace)} inheritFrom={workspace.parentName} />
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
