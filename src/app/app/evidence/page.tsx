import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Archive, CalendarRange, CalendarX, CircleDashed, Clock, Download, FileCheck2, FileSpreadsheet, Fingerprint, PackageOpen, ShieldCheck, Timer, User } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, Field, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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
  { icon: FileCheck2, title: "Summary PDF", text: "What was scanned, found and fixed, and how fast." },
  { icon: FileSpreadsheet, title: "Spreadsheets", text: "Six: scans, findings, history, targets, access, setup changes." },
  { icon: ShieldCheck, title: "Controls note", text: "Which SOC 2 points each file helps with." },
  { icon: Fingerprint, title: "Manifest", text: "A SHA-256 hash of every file." },
  { icon: Timer, title: "Download for", text: `${PACK_DAYS} days. Make a new one any time.` },
];

const PACK_COLUMNS: readonly Column[] = [
  { label: "Status", icon: CircleDashed, width: "110px" },
  { label: "Period", icon: CalendarRange },
  { label: "Asked by", icon: User, width: "170px" },
  { label: "Made", icon: Clock, width: "110px" },
  { label: "Download until", icon: CalendarX, width: "140px" },
  { label: "File", icon: Download, align: "right", width: "150px" },
];

const askedBy = (pack: PackRow): string => pack.requestedBy ?? (pack.source === "api" ? "The API" : "A removed user");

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
    <Sheet columns={PACK_COLUMNS} label="Evidence packs" minWidth="900px">
      {packs.map((pack) => (
        <tr key={pack.id}>
          <Cell>
            <span className={STATUS_CHIP[pack.status].className}>{STATUS_CHIP[pack.status].label}</span>
          </Cell>
          <TitleCell icon={Archive} sub={pack.status === "ready" && pack.sha256 ? `SHA-256 ${pack.sha256}` : undefined}>
            {longDay(pack.period.start)} to {longDay(pack.period.end)}
            {pack.error ? <span className="block text-xs font-normal text-critical">{pack.error}</span> : null}
          </TitleCell>
          <Cell muted>{askedBy(pack)}</Cell>
          <Cell muted>{timeAgo(pack.createdAt)}</Cell>
          <Cell muted>{pack.status === "ready" && pack.expiresAt ? pack.expiresAt.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }) : "None"}</Cell>
          <Cell align="right">
            {pack.status === "ready" && manage && pack.size !== null ? (
              <a href={`/app/evidence/${pack.id}/download`} className={buttonClass("ghost")}>
                <Download aria-hidden="true" />
                ZIP, {sizeText(pack.size)}
              </a>
            ) : null}
          </Cell>
        </tr>
      ))}
    </Sheet>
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
        One ZIP that shows your auditor you scan, find and fix. Packs keep removed targets for {ARCHIVE_DAYS} days.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Section id="build" icon={CalendarRange} title="Make a pack">
          {!plan.evidence ? (
            <Notice kind="lamp">Evidence packs come with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link></Notice>
          ) : null}
          {plan.evidence && !manage ? <Notice kind="info">Only owners and admins can make evidence packs, since a pack lists who has access.</Notice> : null}
          {plan.evidence && manage ? <BuildForm busy={busy} /> : null}
        </Section>
        <Section icon={PackageOpen} title="In each pack">
          <Props>
            {CONTENTS.map((item) => (
              <Prop key={item.title} icon={item.icon} label={item.title}>
                {item.text}
              </Prop>
            ))}
          </Props>
        </Section>
      </div>

      <div className="mt-8">
        <Section id="packs" icon={Archive} title="Your packs" meta={`${packs.length} made`}>
          <PackList packs={packs} manage={manage} />
        </Section>
      </div>
    </>
  );
}
