import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarClock, CircleCheck, Clock, FileText, FileUp, Globe, KeyRound, ListChecks, Network, Play, Radar, Save, Server, Settings2, ShieldCheck, Tag, Trash2 } from "lucide-react";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { ApiSetupForm } from "@/components/app/ApiSetupForm";
import { LoginSetupForm } from "@/components/app/LoginSetupForm";
import { ScanStatus } from "@/components/app/ScanStatus";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { ScanChecklist } from "@/components/app/ScanPicker";
import { ScheduleFields, ScheduleSummary } from "@/components/app/ScheduleFields";
import { SubdomainList } from "@/components/app/SubdomainList";
import { TagChips, TagsForm } from "@/components/app/RiskBits";
import { ButtonLink, GradeBadge, IconTile, SectionTitle, SeverityBadge, buttonClass, panelClass, rowLinkClass, rowsClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT } from "@/lib/grade";
import { rootDomain } from "@/lib/net";
import { planFor } from "@/lib/plans";
import { getLoginSummary, getTarget, getTargetApi, listFindings, listScans, listSubdomains, looksLikeId, type TargetRow } from "@/lib/queries";
import { VERIFY_FILE_PATH, dnsRecordName, proofValue } from "@/lib/verify";
import { deleteTarget, scanNow, setSchedule, verifyTarget } from "../../actions";
import { saveTargetTags } from "../../risk-actions";

export const metadata: Metadata = { title: "Target" };

const OK_TEXT: Readonly<Record<string, string>> = {
  verified: "Ownership confirmed. Your first scan is starting.",
  schedule: "Schedule saved.",
  tags: "Saved the tags.",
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
      <div className="flex items-center gap-3">
        <IconTile icon={KeyRound} tone="lamp" />
        <h2 className="title-3 text-fg-1">Prove you own {target.host}</h2>
      </div>
      <p className="mt-2 text-fg-3">Do one of these. We'll only scan it after this check passes.</p>
      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <div>
          <h3 className="flex items-center gap-2 font-bold text-fg-1"><Server size={17} className="text-lamp-ink" aria-hidden="true" />Option 1: add a DNS record</h3>
          <p className="mt-3 text-sm text-fg-3">Add a TXT record in your DNS settings (Namecheap, Cloudflare, GoDaddy, and so on).</p>
          <p className="sl-label mb-2 mt-5">Name or host</p>
          <Code>{dnsRecordName(target.host)}</Code>
          <p className="sl-label mb-2 mt-5">Value</p>
          <Code>{proofValue(target.verifyToken)}</Code>
          <p className="mt-3 text-xs text-fg-4">Some DNS sites add your domain on their own. If so, type only the part before your domain in the name box.</p>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-bold text-fg-1"><FileUp size={17} className="text-lamp-ink" aria-hidden="true" />Option 2: upload a file</h3>
          <p className="mb-2 mt-3 text-sm text-fg-3">Put a text file on the website at this address:</p>
          <Code>{`https://${target.host}${VERIFY_FILE_PATH}`}</Code>
          <p className="sl-label mb-2 mt-5">File contents</p>
          <Code>{proofValue(target.verifyToken)}</Code>
        </div>
      </div>
      <form action={verifyTarget} className="mt-8">
        <input type="hidden" name="targetId" value={target.id} />
        <button type="submit" className={buttonClass("primary")}>
          <ShieldCheck aria-hidden="true" />
          Check now
        </button>
      </form>
      <p className="mt-6 text-sm text-fg-3">
        Behind a firewall or WAF? Allow <a className="sl-link font-semibold" href="/scanner" target="_blank" rel="noopener">our scanner IP addresses</a> so scans aren&apos;t blocked.
      </p>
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
        <PageTitle title={target.host} icon={Globe}>{target.verifyLapsed ? "Your ownership proof is gone, so scans are paused." : "Added " + timeAgo(target.createdAt)}</PageTitle>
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
        icon={network ? Network : Globe}
        action={
          editable ? (
            <div className="flex flex-wrap items-center gap-3">
              {network ? null : (
                <ButtonLink href={`/app/scans/new?target=${target.id}`} kind="shade" icon={ListChecks}>
                  Pick scans
                </ButtonLink>
              )}
              <form action={scanNow}>
                <input type="hidden" name="targetId" value={target.id} />
                <button type="submit" className={buttonClass("primary")}>
                  <Play aria-hidden="true" />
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
      <section className={`sl-glow flex items-center gap-6 overflow-hidden p-5 [--glow-x:8%] [--glow-y:50%] ${panelClass}`}>
        <GradeBadge grade={target.grade} size="lg" />
        <div>
          <p className="text-sm font-semibold text-fg-4">Security grade</p>
          <p className="title-3 mt-1 text-fg-1">{GRADE_TEXT[target.grade]}</p>
        </div>
      </section>
      <section className="mt-6">
        <SeverityCounts severities={target.openSeverities} />
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr]">
        <section>
          <div className="flex items-baseline justify-between">
            <SectionTitle icon={ListChecks}>Open findings</SectionTitle>
            <Link href={`/app/report?target=${target.id}`} className="sl-link mb-3 inline-flex items-center gap-1.5 text-sm">
              <FileText size={15} aria-hidden="true" />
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
            <p className={`flex items-center gap-3 px-4 py-6 text-fg-3 ${panelClass}`}><CircleCheck size={18} className="text-ok" aria-hidden="true" />No open findings. Nice work.</p>
          )}
          <section className="mt-10">
            <SectionTitle icon={Radar}>Scan history</SectionTitle>
            {scans.length ? (
              <ul className={`text-sm ${rowsClass}`}>
                {scans.map((scan) => (
                  <li key={scan.id}>
                    <Link href={`/app/scans/${scan.id}`} className={`flex items-center justify-between px-4 py-3 ${rowLinkClass}`}>
                      <span className="flex items-center gap-2.5 text-fg-2"><Clock size={15} className="text-fg-4" aria-hidden="true" />{timeAgo(scan.createdAt)}</span>
                      <ScanStatus status={scan.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`px-4 py-6 text-fg-3 ${panelClass}`}>No scans yet. Press Scan now to run the first one.</p>
            )}
          </section>
        </section>
        <aside className="space-y-8">
          <section id="tags">
            <SectionTitle icon={Tag}>Tags</SectionTitle>
            {editable ? (
              <TagsForm action={saveTargetTags} name="targetId" value={target.id} tags={target.tags} hint="Every finding on this target gets these tags, for filters, exports and rules." />
            ) : (
              <TagChips tags={target.tags} />
            )}
          </section>
          <section id="schedule">
            <SectionTitle icon={CalendarClock}>Schedule</SectionTitle>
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
                  <Save aria-hidden="true" />
                  Save schedule
                </button>
              ) : null}
            </form>
            <div className="mt-4">
              <ScheduleSummary values={schedule} checks={target.scheduleChecks} nextRunAt={target.nextRunAt} verified />
            </div>
          </section>
          {network ? null : (
            <details className="rounded-lg bg-bg-6/40 p-4" open={Boolean(api || login)}>
              <summary className="flex cursor-pointer items-center gap-2 font-semibold text-fg-1">
                <Settings2 size={15} aria-hidden="true" /> API and login settings
              </summary>
              <p className="mt-2 text-sm text-fg-3">Only needed to scan an API or pages behind a login.</p>
              <div className="mt-6 space-y-8">
                <ApiSetupForm targetId={target.id} host={target.host} api={api} editable={editable} allowed={plan.attack} />
                <LoginSetupForm targetId={target.id} host={target.host} login={login} editable={editable} allowed={plan.login} />
              </div>
            </details>
          )}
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
        <Trash2 aria-hidden="true" />
        Remove target
      </button>
      <p className="mt-2 text-sm text-fg-4">Scans stop and it leaves every page. Its scan history stays in evidence packs for 400 days.</p>
    </form>
  );
}
