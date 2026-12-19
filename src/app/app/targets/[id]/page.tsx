import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Activity, Award, CalendarClock, CalendarPlus, Clock, Cpu, FileText, FileUp, Globe, KeyRound, ListChecks, Network, Play, Radar, Save, Server, Settings2, ShieldAlert, ShieldCheck, Tag, Trash2, Zap } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { TRIGGER_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { ApiSetupForm } from "@/components/app/ApiSetupForm";
import { LoginSetupForm } from "@/components/app/LoginSetupForm";
import { ScanStatus } from "@/components/app/ScanStatus";
import { SeverityCounts } from "@/components/app/SeverityCounts";
import { ScanChecklist } from "@/components/app/ScanPicker";
import { ScheduleFields, ScheduleSummary } from "@/components/app/ScheduleFields";
import { SubdomainList } from "@/components/app/SubdomainList";
import { TagChips, TagsForm } from "@/components/app/RiskBits";
import { ButtonLink, GradeBadge, SeverityBadge, buttonClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { GRADE_TEXT } from "@/lib/grade";
import { rootDomain } from "@/lib/net";
import { planFor } from "@/lib/plans";
import { describeChecks } from "@/lib/scans";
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

const TRIGGER_LABEL: Readonly<Record<string, string>> = {
  manual: "Started by hand", schedule: "Scheduled", verify: "First scan", rescan: "Rescan", import: "Imported",
};

const FINDING_COLUMNS: readonly Column[] = [
  { label: "Severity", icon: ShieldAlert, width: "120px" },
  { label: "Finding", icon: ListChecks },
  { label: "Last seen", icon: Clock, width: "120px" },
];

const SCAN_COLUMNS: readonly Column[] = [
  { label: "Started", icon: Clock, width: "130px" },
  { label: "Scans", icon: Radar },
  { label: "How it started", icon: Zap, width: "160px" },
  { label: "Status", icon: Activity, width: "120px" },
];

function Code({ children }: { readonly children: ReactNode }): ReactNode {
  return <code className="sl-code block select-all break-all rounded-md bg-bg-6 px-4 py-3">{children}</code>;
}

function VerifyBox({ target }: { readonly target: TargetRow }): ReactNode {
  return (
    <Section icon={KeyRound} title={`Prove you own ${target.host}`}>
      <p className="mb-4 text-[13px] text-fg-3">Do one of these. We'll only scan it after this check passes.</p>
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-fg-1"><Server size={16} className="text-lamp-ink" aria-hidden="true" />Option 1: add a DNS record</h3>
          <p className="mt-2 text-sm text-fg-3">Add a TXT record in your DNS settings (Namecheap, Cloudflare, GoDaddy, and so on).</p>
          <p className="sl-label mb-2 mt-4">Name or host</p>
          <Code>{dnsRecordName(target.host)}</Code>
          <p className="sl-label mb-2 mt-4">Value</p>
          <Code>{proofValue(target.verifyToken)}</Code>
          <p className="mt-3 text-xs text-fg-4">Some DNS sites add your domain on their own. If so, type only the part before your domain in the name box.</p>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-fg-1"><FileUp size={16} className="text-lamp-ink" aria-hidden="true" />Option 2: upload a file</h3>
          <p className="mb-2 mt-2 text-sm text-fg-3">Put a text file on the website at this address:</p>
          <Code>{`https://${target.host}${VERIFY_FILE_PATH}`}</Code>
          <p className="sl-label mb-2 mt-4">File contents</p>
          <Code>{proofValue(target.verifyToken)}</Code>
        </div>
      </div>
      <form action={verifyTarget} className="mt-6">
        <input type="hidden" name="targetId" value={target.id} />
        <button type="submit" className={buttonClass("primary")}>
          <ShieldCheck aria-hidden="true" />
          Check now
        </button>
      </form>
      <p className="mt-4 text-sm text-fg-3">
        Behind a firewall or WAF? Allow <a className="sl-link font-semibold" href="/scanner" target="_blank" rel="noopener">our scanner IP addresses</a> so scans aren&apos;t blocked.
      </p>
    </Section>
  );
}

function ownershipText(target: TargetRow): string {
  const method = target.verifyMethod === "parent" ? "main domain" : target.verifyMethod;
  return `Verified by ${method} ${timeAgo(target.verifiedAt)}`;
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
            <>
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
            </>
          ) : null
        }
      >
        {network ? "Private network, scanned by an internal agent." : `Verified ${timeAgo(target.verifiedAt)}.`} Last scan {timeAgo(target.lastScanAt)}.
      </PageTitle>
      {flash}
      <SeverityCounts severities={target.openSeverities} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <Section
            icon={ListChecks}
            title="Open findings"
            meta={
              <Link href={`/app/report?target=${target.id}`} className="sl-link inline-flex items-center gap-1.5">
                <FileText size={14} aria-hidden="true" />
                Printable report
              </Link>
            }
          >
            <Sheet columns={FINDING_COLUMNS} label="Open findings" minWidth="520px" empty={findings.length ? undefined : "No open findings. Nice work."}>
              {findings.map((finding) => (
                <tr key={finding.id}>
                  <Cell>
                    <SeverityBadge severity={finding.severity} />
                  </Cell>
                  <TitleCell href={`/app/findings/${finding.id}`}>{finding.title}</TitleCell>
                  <Cell muted>{timeAgo(finding.lastSeenAt)}</Cell>
                </tr>
              ))}
            </Sheet>
          </Section>
          <Section icon={Radar} title="Scan history" meta={scans.length ? `${scans.length} scan${scans.length === 1 ? "" : "s"}` : undefined}>
            <Sheet columns={SCAN_COLUMNS} label="Scan history" minWidth="560px" empty={scans.length ? undefined : "No scans yet. Press Scan now to run the first one."}>
              {scans.map((scan) => {
                const Trigger = TRIGGER_ICON[scan.trigger] ?? Radar;
                return (
                  <tr key={scan.id}>
                    <TitleCell href={`/app/scans/${scan.id}`} icon={Clock}>{timeAgo(scan.createdAt)}</TitleCell>
                    <Cell>{describeChecks(scan.checks)}</Cell>
                    <Cell>
                      <span className="inline-flex items-center gap-2">
                        <Trigger size={14} className="text-fg-4" aria-hidden="true" />
                        {TRIGGER_LABEL[scan.trigger] ?? "Scan"}
                      </span>
                    </Cell>
                    <Cell>
                      <ScanStatus status={scan.status} />
                    </Cell>
                  </tr>
                );
              })}
            </Sheet>
          </Section>
        </div>
        <aside className="min-w-0">
          <Section icon={Settings2} title="Details">
            <Props>
              <Prop icon={Award} label="Grade">
                <span className="inline-flex items-center gap-2">
                  <GradeBadge grade={target.grade} />
                  <span className="text-fg-3">{GRADE_TEXT[target.grade]}</span>
                </span>
              </Prop>
              {network ? (
                <Prop icon={Cpu} label="Agent">
                  <Link href="/app/agents" className="sl-link">{target.agentName}</Link>
                </Prop>
              ) : (
                <Prop icon={ShieldCheck} label="Ownership">{ownershipText(target)}</Prop>
              )}
              <Prop icon={CalendarPlus} label="Added">{timeAgo(target.createdAt)}</Prop>
              <Prop icon={Clock} label="Last scan">{timeAgo(target.lastScanAt)}</Prop>
              <Prop icon={CalendarClock} label="Schedule">
                <ScheduleSummary values={schedule} checks={target.scheduleChecks} nextRunAt={target.nextRunAt} verified />
              </Prop>
              <Prop icon={Tag} label="Tags">{target.tags.length ? <TagChips tags={target.tags} /> : null}</Prop>
            </Props>
          </Section>
          {editable ? (
            <Section id="tags" icon={Tag} title="Edit tags">
              <TagsForm action={saveTargetTags} name="targetId" value={target.id} tags={target.tags} hint="Every finding on this target gets these tags, for filters, exports and rules." />
            </Section>
          ) : null}
          {editable ? <DeleteForm targetId={target.id} /> : null}
        </aside>
      </div>

      <div className="mt-8">
        <Section id="schedule" icon={CalendarClock} title="Schedule">
          <form action={setSchedule} className="space-y-5">
            <input type="hidden" name="targetId" value={target.id} />
            <ScheduleFields plan={plan} values={schedule} disabled={!editable} wide />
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
        </Section>
        {network ? null : (
          <Section icon={Settings2} title="API and login">
            <details open={Boolean(api || login)}>
              <summary className="cursor-pointer text-[13px] text-fg-3 hover:text-fg-1">Only needed to scan an API or pages behind a login.</summary>
              <div className="mt-5 grid gap-8 md:grid-cols-2">
                <ApiSetupForm targetId={target.id} host={target.host} api={api} editable={editable} allowed={plan.attack} />
                <LoginSetupForm targetId={target.id} host={target.host} login={login} editable={editable} allowed={plan.login} />
              </div>
            </details>
          </Section>
        )}
        {isMain ? <SubdomainList host={target.host} items={subdomains} editable={editable} /> : null}
      </div>
    </>
  );
}

function DeleteForm({ targetId }: { readonly targetId: string }): ReactNode {
  return (
    <form action={deleteTarget} className="mt-6">
      <input type="hidden" name="targetId" value={targetId} />
      <button type="submit" className={buttonClass("danger")}>
        <Trash2 aria-hidden="true" />
        Remove target
      </button>
      <p className="mt-2 text-[13px] text-fg-4">Scans stop and it leaves every page. Its scan history stays in evidence packs for 400 days.</p>
    </form>
  );
}
