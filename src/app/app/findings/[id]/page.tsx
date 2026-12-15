import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { SeverityBadge, StatusBadge, buttonClass, inputClass, timeAgo } from "@/components/ui";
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
      <p className="mb-2 text-sm">
        <Link href={`/app/targets/${finding.targetId}`} className="text-slate underline">
          {finding.host}
        </Link>
      </p>
      <PageTitle title={finding.title}>
        <span className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <StatusBadge status={finding.status} />
          <span>
            Found by {scanner}. First seen {timeAgo(finding.firstSeenAt)}, last seen {timeAgo(finding.lastSeenAt)}.
          </span>
        </span>
      </PageTitle>
      <Flash error={param(query.error)} />

      <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-8">
          <section>
            <h2 className="text-lg font-bold">Why it matters</h2>
            <p className="mt-2 text-[17px] leading-relaxed">{finding.summary}</p>
          </section>
          <section>
            <h2 className="text-lg font-bold">How to fix it</h2>
            <ol className="prose-fix mt-2 list-decimal space-y-1 pl-6 text-[17px] leading-relaxed">
              {finding.fix.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {finding.fix.by
              ? Object.entries(finding.fix.by).map(([setup, steps]) => (
                  <details key={setup} className="mt-3 rounded-md bg-white px-4 py-3">
                    <summary className="cursor-pointer font-semibold">{setup}</summary>
                    <ol className="mt-2 list-decimal space-y-1 pl-6">
                      {steps.map((step) => (
                        <li key={step} className="font-mono text-sm">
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
              <h2 className="text-lg font-bold">What we saw</h2>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-night p-4 font-mono text-sm text-white/90">{finding.evidence}</pre>
            </section>
          ) : null}
          {finding.refs.length ? (
            <section>
              <h2 className="text-lg font-bold">Learn more</h2>
              <ul className="mt-2 space-y-1">
                {finding.refs.map((ref) => (
                  <li key={ref}>
                    <a href={ref} target="_blank" rel="noreferrer noopener" className="break-all text-sm underline">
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
              <form action={setFindingStatus} className="space-y-2 rounded-lg bg-white p-4">
                <input type="hidden" name="findingId" value={finding.id} />
                <label htmlFor="status" className="block text-sm font-semibold">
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
                <button type="submit" className={buttonClass("ghost")}>
                  Save status
                </button>
                <p className="text-xs text-slate">Accepted and false positive problems don't count against your grade.</p>
              </form>
            </>
          ) : null}
          <section>
            <h2 className="mb-2 text-lg font-bold">History</h2>
            <ul className="space-y-3 text-sm">
              {events.map((event) => (
                <li key={`${event.kind}-${event.createdAt.toISOString()}`} className="border-l-2 border-line pl-3">
                  <p>
                    {event.kind === "status" ? `${event.who ?? "Someone"} changed status to ${STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus}.` : null /* to_status is checked by the database */}
                    {event.kind === "comment" ? `${event.who ?? "Someone"} commented.` : null}
                    {EVENT_TEXT[event.kind] ?? null}
                  </p>
                  {event.note ? <p className="mt-1 text-slate">{event.note}</p> : null}
                  <p className="text-xs text-slate">{timeAgo(event.createdAt)}</p>
                </li>
              ))}
              <li className="border-l-2 border-line pl-3 text-slate">First found {timeAgo(finding.firstSeenAt)}.</li>
            </ul>
            {editable ? (
              <form action={addComment} className="mt-4 space-y-2">
                <input type="hidden" name="findingId" value={finding.id} />
                <textarea name="note" rows={2} required placeholder="Add a note for your team" className={inputClass} />
                <button type="submit" className={buttonClass("ghost")}>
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
