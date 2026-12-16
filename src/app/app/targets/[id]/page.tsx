import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { ApiSetupForm } from "@/components/app/ApiSetupForm";
import { LoginSetupForm } from "@/components/app/LoginSetupForm";
import { ScanStatus } from "@/components/app/ScanStatus";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { ScanChecklist } from "@/components/app/ScanPicker";
import { ScheduleFields, ScheduleSummary } from "@/components/app/ScheduleFields";
import { SubdomainList } from "@/components/app/SubdomainList";
import { ButtonLink, GradeBadge, SectionTitle, SeverityBadge, buttonClass, panelClass, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT } from "@/lib/grade";
import { rootDomain } from "@/lib/net";
import { planFor } from "@/lib/plans";
import { getLoginSummary, getTarget, getTargetApi, listFindings, listScans, listSubdomains, looksLikeId, type TargetRow } from "@/lib/queries";
import { VERIFY_FILE_PATH, dnsRecordName, proofValue } from "@/lib/verify";
import { deleteTarget, scanNow, setSchedule, verifyTarget } from "../../actions";

export const metadata: Metadata = { title: "Target" };

const OK_TEXT: Readonly<Record<string, string>> = {
  verified: "Ownership confirmed. Your first scan is starting.",
  schedule: "Schedule saved.",
  api: "API saved. Pick the API scan on New scan or in the schedule to run it.",
  "api-removed": "API removed.",
  login: "Login saved. The website crawl, attack and API scans will use it.",
  "login-removed": "Login removed.",
  added: "Target added. Its main domain is verified, so its first scan is starting.",
  network: "Network added. Its first scan starts when the agent next checks in, within 30 seconds if it's running.",
};

function Code({ children }: { readonly children: ReactNode }): ReactNode {
  return <code className="sl-code block select-all break-all rounded-md bg-bg-6 px-4 py-3">{children}</code>;
}

function VerifyBox({ target }: { readonly target: TargetRow }): ReactNode {
  return (
    <section className="sl-card sl-card--featured">
      <h2 className="title-3 text-fg-1">Prove you own {target.host}</h2>
      <p className="mt-2 text-fg-3">Do one of these. We'll only scan it after this check passes.</p>
      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <div>
          <h3 className="sl-label text-lamp-ink">Option 1: add a DNS record</h3>
          <p className="mt-3 text-sm text-fg-3">Add a TXT record in your DNS settings (Namecheap, Cloudflare, GoDaddy, and so on).</p>
          <p className="sl-label mb-2 mt-5">Name or host</p>
          <Code>{dnsRecordName(target.host)}</Code>
          <p className="sl-label mb-2 mt-5">Value</p>
          <Code>{proofValue(target.verifyToken)}</Code>
          <p className="mt-3 text-xs text-fg-4">Some DNS sites add your domain on their own. If so, type only the part before your domain in the name box.</p>
        </div>
        <div>
          <h3 className="sl-label text-lamp-ink">Option 2: upload a file</h3>
          <p className="mb-2 mt-3 text-sm text-fg-3">Put a text file on the website at this address:</p>
          <Code>{`https://${target.host}${VERIFY_FILE_PATH}`}</Code>
          <p className="sl-label mb-2 mt-5">File contents</p>
          <Code>{proofValue(target.verifyToken)}</Code>
        </div>
      </div>
      <form action={verifyTarget} className="mt-8">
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
  const network = Boolean(target.agentId);
  const isMain = !network && rootDomain(target.host) === target.host;
  const [findings, scans, subdomains, api, login] = await Promise.all([
    listFindings(workspace.id, { targetId: id, status: "open" }),
    listScans(workspace.id, id),
    isMain ? listSubdomains(workspace.id, id) : Promise.resolve([]),
    getTargetApi(id),
    getLoginSummary(id),
  ]);
  const plan = planFor(workspace.plan);
  const schedule = { schedule: target.schedule, start: target.scheduleStart, timeZone: target.scheduleTz ?? workspace.timeZone };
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
            <div className="flex flex-wrap items-center gap-3">
              {network ? null : (
                <ButtonLink href={`/app/scans/new?target=${target.id}`} kind="shade">
                  Pick scans
                </ButtonLink>
              )}
              <form action={scanNow}>
                <input type="hidden" name="targetId" value={target.id} />
                <button type="submit" className={buttonClass("primary")}>
                  Scan now
                </button>
              </form>
            </div>
          ) : null
        }
      >
        {network ? (
          <>
            Private network, scanned by the agent{" "}
            <Link href="/app/agents" className="sl-link">
              {target.agentName}
            </Link>
            .
          </>
        ) : (
          `Verified by ${target.verifyMethod === "parent" ? "main domain" : target.verifyMethod} ${timeAgo(target.verifiedAt)}.`
        )}{" "}
        Last scan {timeAgo(target.lastScanAt)}.
      </PageTitle>
      {flash}
      <section className="flex items-center gap-6">
        <GradeBadge grade={target.grade} size="lg" />
        <p className="title-3 text-fg-1">{GRADE_TEXT[target.grade]}</p>
      </section>
      <section className="mt-6">
        <SeverityCounts severities={target.openSeverities} />
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr]">
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Open problems</SectionTitle>
            <Link href={`/app/report?target=${target.id}`} className="sl-link mb-3 text-sm">
              Printable report
            </Link>
          </div>
          {findings.length ? (
            <ul className={rowsClass}>
              {findings.map((finding) => (
                <li key={finding.id}>
                  <Link href={`/app/findings/${finding.id}`} className={`flex items-start gap-4 px-4 py-3.5 ${rowLinkClass}`}>
                    <SeverityBadge severity={finding.severity} />
                    <span className="flex-1 font-semibold text-fg-1">{finding.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`px-4 py-6 text-fg-3 ${panelClass}`}>No open problems. Nice work.</p>
          )}
        </section>
        <aside className="space-y-8">
          <section id="schedule">
            <SectionTitle>Schedule</SectionTitle>
            <form action={setSchedule} className="space-y-4">
              <input type="hidden" name="targetId" value={target.id} />
              <ScheduleFields plan={plan} values={schedule} disabled={!editable} />
              {network ? (
                <p className="text-sm text-fg-3">Each run is an internal network scan by the agent.</p>
              ) : (
                <ScanChecklist checks={target.scheduleChecks} disabled={!editable} plan={plan} />
              )}
              {editable ? (
                <button type="submit" className={buttonClass("shade")}>
                  Save schedule
                </button>
              ) : null}
            </form>
            <div className="mt-4">
              <ScheduleSummary values={schedule} checks={target.scheduleChecks} nextRunAt={target.nextRunAt} verified />
            </div>
          </section>
          {network ? null : <ApiSetupForm targetId={target.id} host={target.host} api={api} editable={editable} allowed={plan.attack} />}
          {network ? null : <LoginSetupForm targetId={target.id} host={target.host} login={login} editable={editable} allowed={plan.login} />}
          <section>
            <SectionTitle>Scans</SectionTitle>
            <ul className={`text-sm ${rowsClass}`}>
              {scans.map((scan) => (
                <li key={scan.id}>
                  <Link href={`/app/scans/${scan.id}`} className={`flex items-center justify-between px-4 py-3 ${rowLinkClass}`}>
                    <span className="text-fg-2">{timeAgo(scan.createdAt)}</span>
                    <ScanStatus status={scan.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {editable ? <DeleteForm targetId={target.id} /> : null}
        </aside>
      </div>
      {isMain ? <SubdomainList host={target.host} items={subdomains} editable={editable} /> : null}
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
