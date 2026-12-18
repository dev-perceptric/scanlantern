import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Archive, CalendarRange, Download, FileCheck2, FileSpreadsheet, Fingerprint, ShieldCheck } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, Field, Notice, SectionTitle, buttonClass, inputClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { canManage, requireWorkspace } from "@/lib/auth";
import { ARCHIVE_DAYS, MAX_PERIOD_DAYS, PACK_DAYS, PERIOD_PRESETS, dayText, listPacks, presetPeriod, type PackRow } from "@/lib/evidence";
import { planFor } from "@/lib/plans";
import { buildEvidencePack } from "../evidence-actions";

export const metadata: Metadata = { title: "SOC 2 evidence" };

const OK_TEXT: Readonly<Record<string, string>> = {
  queued: "Making the pack. Big workspaces take a few minutes. It shows below when it's ready.",
};

const KB = 1024;
const MB = KB * KB;
const DEFAULT_PRESET = 12;

const STATUS_CHIP: Readonly<Record<PackRow["status"], { readonly label: string; readonly className: string }>> = {
  queued: { label: "Waiting", className: "sl-chip" },
  building: { label: "Making", className: "sl-chip sl-chip--lamp" },
  ready: { label: "Ready", className: "sl-chip sl-chip--ok" },
  failed: { label: "Failed", className: "sl-chip sl-chip--critical" },
  expired: { label: "Expired", className: "sl-chip" },
};

const longDay = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
const sizeText = (bytes: number): string => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / KB))} KB`);

const CONTENTS: readonly { readonly icon: typeof Archive; readonly title: string; readonly text: string }[] = [
  { icon: FileCheck2, title: "Summary PDF", text: "What was scanned, how often, what was found and how fast it was fixed." },
  { icon: FileSpreadsheet, title: "Six spreadsheets", text: "Scans, findings, finding history, targets, access and setup changes." },
  { icon: ShieldCheck, title: "Controls note", text: "Which SOC 2 points each file is commonly used for." },
  { icon: Fingerprint, title: "Manifest", text: "A SHA-256 hash of every file, so your auditor can check nothing changed." },
];

function BuildForm({ busy }: { readonly busy: boolean }): ReactNode {
  const today = dayText(new Date());
  const year = presetPeriod(DEFAULT_PRESET);
  return (
    <form action={buildEvidencePack} className={`space-y-5 p-5 ${panelClass}`}>
      <fieldset>
        <legend className="sl-label mb-3">Period</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {PERIOD_PRESETS.map((months) => (
            <label key={months} className="flex items-center gap-2 text-fg-2">
              <input type="radio" name="period" value={String(months)} defaultChecked={months === DEFAULT_PRESET} />
              Last {months} months
            </label>
          ))}
          <label className="flex items-center gap-2 text-fg-2">
            <input type="radio" name="period" value="custom" />
            Pick dates
          </label>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From" hint="Used with Pick dates.">
          <input type="date" name="start" defaultValue={year.start} max={today} className={inputClass} />
        </Field>
        <Field label="To" hint={`Up to ${MAX_PERIOD_DAYS} days after the start.`}>
          <input type="date" name="end" defaultValue={today} max={today} className={inputClass} />
        </Field>
      </div>
      <p className="text-sm text-fg-4">Dates are in UTC. Ask your auditor for your audit window and match it here.</p>
      <button type="submit" className={buttonClass("primary")} disabled={busy}>
        <Archive aria-hidden="true" />
        {busy ? "A pack is being made" : "Make evidence pack"}
      </button>
    </form>
  );
}

function PackList({ packs, manage }: { readonly packs: readonly PackRow[]; readonly manage: boolean }): ReactNode {
  if (!packs.length) {
    return (
      <Empty title="No packs yet" icon={Archive}>
        <p>Pick a period above and make your first pack.</p>
      </Empty>
    );
  }
  return (
    <ul className={rowsClass}>
      {packs.map((pack) => (
        <li key={pack.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
          <span className={STATUS_CHIP[pack.status].className}>{STATUS_CHIP[pack.status].label}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-fg-1">{longDay(pack.period.start)} to {longDay(pack.period.end)}</span>
            <span className="block text-sm text-fg-4">
              Asked by {pack.requestedBy ?? (pack.source === "api" ? "the API" : "a removed user")} {timeAgo(pack.createdAt)}
              {pack.status === "ready" && pack.expiresAt ? `. Download until ${pack.expiresAt.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}` : ""}
              {pack.error ? `. ${pack.error}` : ""}
            </span>
            {pack.status === "ready" && pack.sha256 ? <span className="mt-1 block break-all font-mono text-xs text-fg-4">SHA-256 {pack.sha256}</span> : null}
          </span>
          {pack.status === "ready" && manage && pack.size !== null ? (
            <a href={`/app/evidence/${pack.id}/download`} className={buttonClass("ghost")}>
              <Download aria-hidden="true" />
              ZIP, {sizeText(pack.size)}
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export default async function EvidencePage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const manage = canManage(workspace);
  const packs = await listPacks(workspace.id);
  const busy = packs.some((pack) => pack.status === "queued" || pack.status === "building");
  return (
    <>
      {busy ? <AutoRefresh /> : null}
      <PageTitle title="SOC 2 evidence" icon={PAGE_ICON.evidence}>
        One ZIP that shows your auditor you scan on a schedule, find weak spots and fix them. Packs keep targets you removed for {ARCHIVE_DAYS} days.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />

      <section className="mb-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CONTENTS.map((item) => (
          <div key={item.title} className={`p-4 ${panelClass}`}>
            <p className="flex items-center gap-2 font-semibold text-fg-1">
              <item.icon size={17} className="text-lamp-ink" aria-hidden="true" />
              {item.title}
            </p>
            <p className="mt-1 text-sm text-fg-3">{item.text}</p>
          </div>
        ))}
      </section>

      <section id="build" className="mb-12">
        <SectionTitle icon={CalendarRange}>Make a pack</SectionTitle>
        {!plan.evidence ? (
          <Notice kind="lamp">Evidence packs come with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
        ) : null}
        {plan.evidence && !manage ? <Notice kind="info">Only owners and admins can make evidence packs, since a pack lists who has access.</Notice> : null}
        {plan.evidence && manage ? <BuildForm busy={busy} /> : null}
      </section>

      <section id="packs">
        <SectionTitle icon={Archive}>Your packs</SectionTitle>
        <PackList packs={packs} manage={manage} />
        <p className="mt-3 text-sm text-fg-4">Each pack can be downloaded for {PACK_DAYS} days. Make a new one any time; the data stays.</p>
      </section>
    </>
  );
}
