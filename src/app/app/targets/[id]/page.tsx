import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { GradeBadge, SeverityBadge, buttonClass, inputClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT } from "@/lib/grade";
import { SCHEDULES, SCHEDULE_LABEL, planFor } from "@/lib/plans";
import { getTarget, listFindings, listScans, looksLikeId, type TargetRow } from "@/lib/queries";
import { VERIFY_FILE_PATH, dnsRecordName, proofValue } from "@/lib/verify";
import { deleteTarget, scanNow, setSchedule, verifyTarget } from "../../actions";

export const metadata: Metadata = { title: "Target" };

const OK_TEXT: Readonly<Record<string, string>> = {
  verified: "Ownership confirmed. Your first scan is starting.",
  schedule: "Schedule saved.",
};

function Code({ children }: { readonly children: ReactNode }): ReactNode {
  return <code className="block select-all break-all rounded bg-night px-3 py-2 font-mono text-sm text-lamp-soft">{children}</code>;
}

function VerifyBox({ target }: { readonly target: TargetRow }): ReactNode {
  return (
    <section className="rounded-lg border-2 border-lamp bg-white p-6">
      <h2 className="text-xl font-bold">Prove you own {target.host}</h2>
      <p className="mt-1 text-slate">Do one of these. We'll only scan it after this check passes.</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="font-bold">Option 1: add a DNS record</h3>
          <p className="mt-1 text-sm text-slate">Add a TXT record in your DNS settings (Namecheap, Cloudflare, GoDaddy, and so on).</p>
          <p className="mt-3 text-sm font-semibold">Name or host</p>
          <Code>{dnsRecordName(target.host)}</Code>
          <p className="mt-3 text-sm font-semibold">Value</p>
          <Code>{proofValue(target.verifyToken)}</Code>
          <p className="mt-2 text-xs text-slate">Some DNS sites add your domain on their own. If so, type only the part before your domain in the name box.</p>
        </div>
        <div>
          <h3 className="font-bold">Option 2: upload a file</h3>
          <p className="mt-1 text-sm text-slate">Put a text file on the website at this address:</p>
          <Code>{`https://${target.host}${VERIFY_FILE_PATH}`}</Code>
          <p className="mt-3 text-sm font-semibold">File contents</p>
          <Code>{proofValue(target.verifyToken)}</Code>
        </div>
      </div>
      <form action={verifyTarget} className="mt-6">
        <input type="hidden" name="targetId" value={target.id} />
        <button type="submit" className={buttonClass("primary")}>
          Check now
        </button>
      </form>
    </section>
  );
}

export default async function TargetPage({ params, searchParams }: { readonly params: IdParams; readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { id } = await params;
  const query = await searchParams;
  const { workspace } = await requireWorkspace();
  if (!looksLikeId(id)) notFound();
  const target = await getTarget(workspace.id, id);
  if (!target) notFound();
  const editable = canEdit(workspace);
  const [findings, scans] = await Promise.all([listFindings(workspace.id, { targetId: id, status: "open" }), listScans(workspace.id, id)]);
  const plan = planFor(workspace.plan);
  const flash = <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />;

  if (!target.verifiedAt || target.verifyLapsed) {
    return (
      <>
        <PageTitle title={target.host}>{target.verifyLapsed ? "Your ownership proof is gone, so scans are paused." : "Added " + timeAgo(target.createdAt)}</PageTitle>
        {flash}
        {editable ? <VerifyBox target={target} /> : <p>An owner or admin needs to verify this target.</p>}
        {editable ? <DeleteForm targetId={target.id} /> : null}
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={target.host}
        action={
          editable ? (
            <form action={scanNow}>
              <input type="hidden" name="targetId" value={target.id} />
              <button type="submit" className={buttonClass("primary")}>
                Scan now
              </button>
            </form>
          ) : null
        }
      >
        Verified by {target.verifyMethod === "parent" ? "main domain" : target.verifyMethod} {timeAgo(target.verifiedAt)}. Last scan {timeAgo(target.lastScanAt)}.
      </PageTitle>
      {flash}
      <section className="flex items-center gap-5 rounded-lg bg-white p-6">
        <GradeBadge grade={target.grade} size="lg" />
        <p className="text-xl font-bold">{GRADE_TEXT[target.grade]}</p>
      </section>
      <section className="mt-6">
        <SeverityCounts severities={target.openSeverities} />
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold">Open problems</h2>
            <Link href={`/app/report?target=${target.id}`} className="text-sm underline">
              Printable report
            </Link>
          </div>
          {findings.length ? (
            <ul className="divide-y divide-line rounded-lg bg-white">
              {findings.map((finding) => (
                <li key={finding.id}>
                  <Link href={`/app/findings/${finding.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-paper">
                    <SeverityBadge severity={finding.severity} />
                    <span className="flex-1">{finding.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-white px-4 py-6 text-slate">No open problems. Nice work.</p>
          )}
        </section>
        <aside className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-bold">Schedule</h2>
            <form action={setSchedule} className="flex gap-2">
              <input type="hidden" name="targetId" value={target.id} />
              <select name="schedule" defaultValue={target.schedule} disabled={!editable} className={inputClass} aria-label="Scan schedule">
                {SCHEDULES.map((schedule) => (
                  <option key={schedule} value={schedule} disabled={!plan.schedules.includes(schedule)}>
                    {SCHEDULE_LABEL[schedule]}
                    {plan.schedules.includes(schedule) ? "" : " (upgrade)"}
                  </option>
                ))}
              </select>
              {editable ? (
                <button type="submit" className={buttonClass("ghost")}>
                  Save
                </button>
              ) : null}
            </form>
            {target.nextRunAt ? <p className="mt-2 text-sm text-slate">Next scan {timeAgo(target.nextRunAt)}.</p> : null}
          </section>
          <section>
            <h2 className="mb-3 text-lg font-bold">Scans</h2>
            <ul className="divide-y divide-line rounded-lg bg-white text-sm">
              {scans.map((scan) => (
                <li key={scan.id}>
                  <Link href={`/app/scans/${scan.id}`} className="flex items-center justify-between px-4 py-2 hover:bg-paper">
                    <span>{timeAgo(scan.createdAt)}</span>
                    <ScanStatus status={scan.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {editable ? <DeleteForm targetId={target.id} /> : null}
        </aside>
      </div>
    </>
  );
}

function DeleteForm({ targetId }: { readonly targetId: string }): ReactNode {
  return (
    <form action={deleteTarget} className="mt-8">
      <input type="hidden" name="targetId" value={targetId} />
      <button type="submit" className={buttonClass("danger")}>
        Remove target and its history
      </button>
    </form>
  );
}
