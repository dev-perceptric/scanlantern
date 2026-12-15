import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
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
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href={`/app/targets/${finding.targetId}`} className="sl-link font-mono text-fg-3">
          {finding.host}
        </Link>
      </p>
      <PageTitle title={finding.title}>
        <span className="flex flex-wrap items-center gap-3">
          <SeverityBadge severity={finding.severity} />
          <StatusBadge status={finding.status} />
          <span className="text-sm text-fg-4">
            Found by {scanner}. First seen {timeAgo(finding.firstSeenAt)}, last seen {timeAgo(finding.lastSeenAt)}.
          </span>
        </span>
      </PageTitle>
      <Flash error={param(query.error)} />

      <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-10">
          <section>
            <SectionTitle>Why it matters</SectionTitle>
            <p className="body-l text-fg-2">{finding.summary}</p>
          </section>
          <section>
            <SectionTitle>How to fix it</SectionTitle>
            <ol className="prose-fix body-l list-decimal space-y-1 pl-6 text-fg-2 marker:font-mono marker:text-lamp-ink">
              {finding.fix.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {finding.fix.by
              ? Object.entries(finding.fix.by).map(([setup, steps]) => (
                  <details key={setup} className={`mt-4 px-4 py-3 ${panelClass}`}>
                    <summary className="cursor-pointer font-semibold text-fg-1">{setup}</summary>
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
              <SectionTitle>What we saw</SectionTitle>
              <pre className="sl-code max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg-6 p-4">{finding.evidence}</pre>
            </section>
          ) : null}
          {finding.refs.length ? (
            <section>
              <SectionTitle>Learn more</SectionTitle>
              <ul className="space-y-2">
                {finding.refs.map((ref) => (
                  <li key={ref}>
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
                  Rescan to check my fix
                </button>
              </form>
              <form action={setFindingStatus} className={`space-y-3 p-5 ${panelClass}`}>
                <input type="hidden" name="findingId" value={finding.id} />
                <label htmlFor="status" className="sl-label block">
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
                  Save status
                </button>
                <p className="text-xs text-fg-4">Accepted and false positive problems don't count against your grade.</p>
              </form>
            </>
          ) : null}
          <section>
            <SectionTitle>History</SectionTitle>
            <ul className="space-y-4 text-sm text-fg-3">
              {events.map((event) => (
                <li key={`${event.kind}-${event.createdAt.toISOString()}`} className="relative pl-5 before:absolute before:left-0 before:top-[7px] before:size-2 before:rounded-[2px] before:bg-bg-3">
                  <p>
                    {event.kind === "status" ? `${event.who ?? "Someone"} changed status to ${STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus}.` : null /* to_status is checked by the database */}
                    {event.kind === "comment" ? `${event.who ?? "Someone"} commented.` : null}
                    {EVENT_TEXT[event.kind] ?? null}
                  </p>
                  {event.note ? <p className="mt-1 text-fg-2">{event.note}</p> : null}
                  <p className="mt-1 text-xs text-fg-4">{timeAgo(event.createdAt)}</p>
                </li>
              ))}
              <li className="relative pl-5 text-fg-4 before:absolute before:left-0 before:top-[7px] before:size-2 before:rounded-[2px] before:bg-bg-3">First found {timeAgo(finding.firstSeenAt)}.</li>
            </ul>
            {editable ? (
              <form action={addComment} className="mt-4 space-y-2">
                <input type="hidden" name="findingId" value={finding.id} />
                <textarea name="note" rows={2} required placeholder="Add a note for your team" className={inputClass} />
                <button type="submit" className={buttonClass("shade")}>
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
