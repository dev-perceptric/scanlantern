import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, BookOpen, CircleDashed, ExternalLink, Eye, History, Lightbulb, MessageSquarePlus, RefreshCw, Save, ScanSearch, Terminal, Wrench } from "lucide-react";
import { SEVERITY_ICON, STEP_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { SectionTitle, SeverityBadge, StatusBadge, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { SCANNER_LABEL, STATUS_LABEL, type Scanner } from "@/lib/findings";
import { findingEvents, getFinding, looksLikeId } from "@/lib/queries";
import { addComment, scanNow, setFindingStatus } from "../../actions";

export const metadata: Metadata = { title: "Finding" };

const SETTABLE = ["open", "accepted", "false_positive"] as const;

const EVENT_TEXT: Readonly<Record<string, string>> = {
  auto_fixed: "A scan no longer saw this, so it was marked fixed.",
  reopened: "A scan saw this again, so it was reopened.",
};

export default async function FindingPage({ params, searchParams }: { readonly params: IdParams; readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { id } = await params;
  const query = await searchParams;
  const { workspace } = await requireWorkspace();
  if (!looksLikeId(id)) notFound();
  const finding = await getFinding(workspace.id, id);
  if (!finding) notFound();
  const events = await findingEvents(id);
  const editable = canEdit(workspace);
  const scanner = SCANNER_LABEL[finding.scanner as Scanner] ?? finding.scanner; // unknown scanners fall back to the raw name
  const ScannerIcon = STEP_ICON[finding.scanner as Scanner] ?? ScanSearch; // same fallback as the label
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href={`/app/targets/${finding.targetId}`} className="inline-flex items-center gap-2 font-mono text-fg-3 hover:text-fg-1">
          <ArrowLeft size={15} aria-hidden="true" />
          {finding.host}
        </Link>
      </p>
      <PageTitle title={finding.title} icon={SEVERITY_ICON[finding.severity]}>
        <span className="flex flex-wrap items-center gap-3">
          <SeverityBadge severity={finding.severity} />
          <StatusBadge status={finding.status} />
          <span className="inline-flex items-center gap-2 text-sm text-fg-4">
            <ScannerIcon size={15} aria-hidden="true" />
            Found by {scanner}. First seen {timeAgo(finding.firstSeenAt)}, last seen {timeAgo(finding.lastSeenAt)}.
          </span>
        </span>
      </PageTitle>
      <Flash error={param(query.error)} />

      <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-10">
          <section>
            <SectionTitle icon={Lightbulb}>Why it matters</SectionTitle>
            <p className="body-l text-fg-2">{finding.summary}</p>
          </section>
          <section>
            <SectionTitle icon={Wrench}>How to fix it</SectionTitle>
            <ol className={`divide-y divide-line ${panelClass}`}>
              {finding.fix.steps.map((step, index) => (
                <li key={step} className="flex gap-4 px-5 py-4 text-fg-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lamp-soft font-mono text-xs font-semibold text-lamp-ink">{index + 1}</span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            {finding.fix.by
              ? Object.entries(finding.fix.by).map(([setup, steps]) => (
                  <details key={setup} className={`mt-4 px-4 py-3 ${panelClass}`}>
                    <summary className="flex cursor-pointer items-center gap-2 font-semibold text-fg-1"><Terminal size={16} className="text-fg-4" aria-hidden="true" />{setup}</summary>
                    <ol className="mt-3 list-decimal space-y-1 pl-6 text-fg-2">
                      {steps.map((step) => (
                        <li key={step} className="sl-code">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </details>
                ))
              : null}
          </section>
          {finding.evidence ? (
            <section>
              <SectionTitle icon={Eye}>What we saw</SectionTitle>
              <pre className="sl-code max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-ground-deep p-4 shadow-[inset_0_0_0_1px_var(--line)]">{finding.evidence}</pre>
            </section>
          ) : null}
          {finding.refs.length ? (
            <section>
              <SectionTitle icon={BookOpen}>Learn more</SectionTitle>
              <ul className="space-y-2">
                {finding.refs.map((ref) => (
                  <li key={ref} className="flex items-start gap-2">
                    <ExternalLink size={14} className="mt-1 shrink-0 text-fg-4" aria-hidden="true" />
                    <a href={ref} target="_blank" rel="noreferrer noopener" className="sl-link break-all text-sm">
                      {ref}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-8">
          {editable ? (
            <>
              <form action={scanNow}>
                <input type="hidden" name="targetId" value={finding.targetId} />
                <input type="hidden" name="trigger" value="rescan" />
                <button type="submit" className={`${buttonClass("primary")} w-full`}>
                  <RefreshCw aria-hidden="true" />
                  Rescan to check my fix
                </button>
              </form>
              <form action={setFindingStatus} className={`space-y-3 p-5 ${panelClass}`}>
                <input type="hidden" name="findingId" value={finding.id} />
                <label htmlFor="status" className="flex items-center gap-2 font-bold text-fg-1">
                  <CircleDashed size={16} className="text-fg-4" aria-hidden="true" />
                  Change status
                </label>
                <select id="status" name="status" defaultValue={finding.status === "fixed" ? "open" : finding.status} className={inputClass}>
                  {SETTABLE.map((value) => (
                    <option key={value} value={value}>
                      {STATUS_LABEL[value]}
                    </option>
                  ))}
                </select>
                <textarea name="note" rows={2} placeholder="Why? (optional)" className={inputClass} />
                <button type="submit" className={buttonClass("shade")}>
                  <Save aria-hidden="true" />
                  Save status
                </button>
                <p className="text-xs text-fg-4">Accepted and false positive problems don't count against your grade.</p>
              </form>
            </>
          ) : null}
          <section>
            <SectionTitle icon={History}>History</SectionTitle>
            <ul className="space-y-4 text-sm text-fg-3">
              {events.map((event) => (
                <li key={`${event.kind}-${event.createdAt.toISOString()}`} className="relative pl-6 before:absolute before:left-[3px] before:top-[7px] before:size-2.5 before:rounded-full before:bg-bg-7 before:shadow-[0_0_0_2px_var(--fg-5)]">
                  <p>
                    {event.kind === "status" ? `${event.who ?? "Someone"} changed status to ${STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus}.` : null /* to_status is checked by the database */}
                    {event.kind === "comment" ? `${event.who ?? "Someone"} commented.` : null}
                    {EVENT_TEXT[event.kind] ?? null}
                  </p>
                  {event.note ? <p className="mt-1 text-fg-2">{event.note}</p> : null}
                  <p className="mt-1 text-xs text-fg-4">{timeAgo(event.createdAt)}</p>
                </li>
              ))}
              <li className="relative pl-6 text-fg-4 before:absolute before:left-[3px] before:top-[7px] before:size-2.5 before:rounded-full before:bg-lamp">First found {timeAgo(finding.firstSeenAt)}.</li>
            </ul>
            {editable ? (
              <form action={addComment} className="mt-4 space-y-2">
                <input type="hidden" name="findingId" value={finding.id} />
                <textarea name="note" rows={2} required placeholder="Add a note for your team" className={inputClass} />
                <button type="submit" className={buttonClass("shade")}>
                  <MessageSquarePlus aria-hidden="true" />
                  Add note
                </button>
              </form>
            ) : null}
          </section>
        </aside>
      </div>
    </>
  );
}
