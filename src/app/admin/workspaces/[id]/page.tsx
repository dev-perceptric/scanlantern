import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  Activity, ArrowLeft, Ban, Building2, CalendarClock, CircleCheck, Clock, CreditCard, ExternalLink, Eye, Gauge, Globe, KeyRound, Layers, ListChecks, Mail, MapPin,
  MoreHorizontal, Pause, Play, Radar, ShieldCheck, Square, User, Users,
} from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { Flash, PageTitle, param, type IdParams, type SearchParams } from "@/components/app/PageTitle";
import { ScanStatus } from "@/components/app/ScanStatus";
import { Notice, buttonClass, inputClass, timeAgo } from "@/components/ui";
import {
  adminScans, adminWorkspace, auditFor, isPlanId, requireAdmin, stripeLink, workspaceMembers, workspaceTargets, workspaceUsage, type AdminScan, type AdminTarget,
} from "@/lib/admin";
import { PLAN_IDS, PLANS, planFor } from "@/lib/plans";
import { looksLikeId } from "@/lib/queries";
import { cancelScan, pauseTarget, sendPasswordReset, setPlan, suspendWorkspace, unpauseTarget, unsuspendWorkspace, viewAs } from "../../actions";

export const metadata: Metadata = { title: "Workspace" };

const AUDIT_ROWS = 25;
const SCAN_ROWS = 15;
const PERCENT = 100;
const FULL = 1;

const TARGET_COLUMNS: readonly Column[] = [
  { label: "Host", icon: Globe },
  { label: "Schedule", icon: CalendarClock, width: "120px" },
  { label: "Open findings", icon: ListChecks, align: "right", width: "130px" },
  { label: "Scanning", icon: Activity, width: "200px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" },
];

const SCAN_COLUMNS: readonly Column[] = [
  { label: "Host", icon: Globe },
  { label: "Status", icon: Activity, width: "120px" },
  { label: "Note", icon: ListChecks },
  { label: "Started", icon: Clock, width: "120px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "90px" },
];

const AUDIT_COLUMNS: readonly Column[] = [
  { label: "Action", icon: Activity, width: "170px" },
  { label: "Who", icon: User, width: "170px" },
  { label: "Detail", icon: ListChecks },
  { label: "When", icon: Clock, width: "120px" },
];

const MEMBER_COLUMNS: readonly Column[] = [
  { label: "Person", icon: User },
  { label: "Role", icon: Users, width: "90px" },
  { label: "2FA", icon: ShieldCheck, width: "60px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" },
];

/** A short, readable line from an audit entry's detail: "host: a.com, trigger: manual". Ids are left out: they make rows long and say little. */
const detailLine = (detail: Readonly<Record<string, unknown>>): string =>
  Object.entries(detail)
    .filter(([, value]) => value !== null && value !== undefined && typeof value !== "object" && !looksLikeId(String(value)))
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(", ");

function TargetRow({ target }: { readonly target: AdminTarget }): ReactNode {
  return (
    <tr>
      <TitleCell icon={Globe} sub={target.verified ? undefined : "Not verified"}>
        <span className="font-mono text-[13px]">{target.host}</span>
      </TitleCell>
      <Cell muted>{target.schedule === "off" ? "Off" : target.schedule}</Cell>
      <Cell num align="right">{target.openFindings}</Cell>
      <Cell>
        {target.pausedAt ? (
          <span className="sl-chip sl-chip--critical" title={target.pausedReason ?? undefined}>
            <Pause aria-hidden="true" />
            Paused {timeAgo(target.pausedAt)}
          </span>
        ) : (
          <span className="text-fg-4">Allowed</span>
        )}
      </Cell>
      <Cell align="right">
        <form action={target.pausedAt ? unpauseTarget : pauseTarget}>
          <input type="hidden" name="targetId" value={target.id} />
          <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact">
            {target.pausedAt ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {target.pausedAt ? "Unpause" : "Pause"}
          </button>
        </form>
      </Cell>
    </tr>
  );
}

function ScanRow({ scan, back }: { readonly scan: AdminScan; readonly back: string }): ReactNode {
  const active = scan.status === "queued" || scan.status === "running";
  return (
    <tr>
      <TitleCell icon={Radar}>
        <span className="font-mono text-[13px]">{scan.host}</span>
      </TitleCell>
      <Cell>
        <ScanStatus status={scan.status} />
      </Cell>
      <Cell muted>{scan.error ?? scan.step ?? ""}</Cell>
      <Cell muted>{timeAgo(scan.createdAt)}</Cell>
      <Cell align="right">
        {active ? (
          <form action={cancelScan}>
            <input type="hidden" name="scanId" value={scan.id} />
            <input type="hidden" name="back" value={back} />
            <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact">
              <Square aria-hidden="true" />
              Stop
            </button>
          </form>
        ) : null}
      </Cell>
    </tr>
  );
}

export default async function AdminWorkspacePage({ params, searchParams }: { readonly params: IdParams; readonly searchParams: SearchParams }): Promise<ReactNode> {
  await requireAdmin();
  const { id } = await params;
  const query = await searchParams;
  const workspace = looksLikeId(id) ? await adminWorkspace(id) : undefined;
  if (!workspace) notFound();
  const plan = isPlanId(workspace.plan) ? workspace.plan : "free";
  const path = `/admin/workspaces/${workspace.id}`;
  const [targets, scans, members, usage, audit] = await Promise.all([
    workspaceTargets(workspace.id),
    adminScans("all", workspace.id),
    workspaceMembers(workspace.id),
    workspaceUsage(workspace.id, plan),
    auditFor(workspace.id, AUDIT_ROWS),
  ]);
  return (
    <>
      <Link href="/admin/workspaces" className="sl-link mb-3 inline-flex items-center gap-1.5 text-xs">
        <ArrowLeft size={14} aria-hidden="true" />
        All workspaces
      </Link>
      <PageTitle
        title={workspace.name}
        icon={Building2}
        action={
          <form action={viewAs}>
            <input type="hidden" name="workspaceId" value={workspace.id} />
            <button type="submit" className={buttonClass("primary")}>
              <Eye aria-hidden="true" />
              View as customer
            </button>
          </form>
        }
      >
        {workspace.parentName ? `Client of ${workspace.parentName}. ` : ""}Opened {timeAgo(workspace.createdAt)}. Viewing as the customer is read-only, and every page you open is logged.
      </PageTitle>
      <Flash error={param(query.error)} ok={param(query.ok)} />
      {workspace.suspendedAt ? (
        <div className="mb-6">
          <Notice kind="error">
            Suspended {timeAgo(workspace.suspendedAt)}: {workspace.suspendedReason}
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-10">
          <Section icon={Globe} title="Targets" meta={`${targets.length}`}>
            <Sheet columns={TARGET_COLUMNS} label="Targets" minWidth="640px" empty={targets.length ? undefined : "No targets yet."}>
              {targets.map((target) => (
                <TargetRow key={target.id} target={target} />
              ))}
            </Sheet>
          </Section>
          <Section icon={Radar} title="Recent scans" meta={<Link href={`/admin/scans?filter=all`} className="sl-link text-xs">All scans</Link>}>
            <Sheet columns={SCAN_COLUMNS} label="Recent scans" minWidth="640px" empty={scans.length ? undefined : "No scans yet."}>
              {scans.slice(0, SCAN_ROWS).map((scan) => (
                <ScanRow key={scan.id} scan={scan} back={path} />
              ))}
            </Sheet>
          </Section>
          <Section icon={Users} title="People">
            <Sheet columns={MEMBER_COLUMNS} label="People" minWidth="560px" empty={members.length ? undefined : "Nobody is in this workspace."}>
              {members.map((member) => (
                <tr key={member.userId}>
                  <TitleCell icon={User} sub={member.name || undefined}>
                    {member.email}
                  </TitleCell>
                  <Cell muted>{member.role}</Cell>
                  <Cell>{member.totp ? <CircleCheck size={15} className="text-ok" aria-label="On" /> : <span className="text-fg-5">Off</span>}</Cell>
                  <Cell align="right">
                    <form action={sendPasswordReset}>
                      <input type="hidden" name="workspaceId" value={workspace.id} />
                      <input type="hidden" name="userId" value={member.userId} />
                      <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact" title="Email a one-hour password reset link">
                        <KeyRound aria-hidden="true" />
                        Send reset
                      </button>
                    </form>
                  </Cell>
                </tr>
              ))}
            </Sheet>
          </Section>
          <Section icon={Activity} title="Audit log" meta={`Last ${AUDIT_ROWS}`}>
            <Sheet columns={AUDIT_COLUMNS} label="Audit log" minWidth="640px" empty={audit.length ? undefined : "Nothing logged yet."}>
              {audit.map((row) => (
                <tr key={row.id}>
                  <Cell mono>{row.action}</Cell>
                  <Cell muted>
                    <span className="block max-w-[160px] truncate" title={row.who ?? undefined}>
                      {row.who ?? "ScanLantern"}
                    </span>
                  </Cell>
                  <Cell muted>
                    <span className="block max-w-[230px] truncate" title={detailLine(row.detail)}>
                      {detailLine(row.detail)}
                    </span>
                  </Cell>
                  <Cell muted>{timeAgo(row.at)}</Cell>
                </tr>
              ))}
            </Sheet>
          </Section>
        </div>

        <aside className="space-y-8">
          <Section icon={Layers} title="Details">
            <Props>
              <Prop icon={Layers} label="Plan">
                {planFor(workspace.plan).name}
                {workspace.planOverride ? " (set by hand)" : ""}
              </Prop>
              <Prop icon={CreditCard} label="Billing">{workspace.billingStatus ?? "No subscription"}</Prop>
              <Prop icon={Mail} label="Owner">{workspace.owner}</Prop>
              <Prop icon={Clock} label="Last scan">{timeAgo(workspace.lastScanAt)}</Prop>
              <Prop icon={MapPin} label="Id">
                <code className="sl-code select-all text-[11px]">{workspace.id}</code>
              </Prop>
              {workspace.stripeCustomerId ? (
                <Prop icon={ExternalLink} label="Stripe">
                  <a href={stripeLink(workspace.stripeCustomerId)} target="_blank" rel="noreferrer" className="sl-link">
                    Open customer
                  </a>
                </Prop>
              ) : null}
            </Props>
          </Section>

          <Section icon={Gauge} title="Usage">
            <ul className="space-y-3">
              {usage.map((item) => {
                const share = item.limit ? Math.min(item.used / item.limit, FULL) : 0;
                return (
                  <li key={item.label}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-fg-3">{item.label}</span>
                      <span className={`font-mono ${item.used > item.limit ? "text-critical" : "text-fg-2"}`}>
                        {item.used.toLocaleString("en-US")} / {item.limit.toLocaleString("en-US")}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-bg-5" aria-hidden="true">
                      <div className={`h-full rounded-full ${item.used > item.limit ? "bg-critical" : "bg-lamp"}`} style={{ width: `${share * PERCENT}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section icon={CreditCard} title="Change plan">
            {workspace.parentName ? (
              <p className="text-sm text-fg-3">A client workspace shares its MSP's plan. Change it on the MSP workspace.</p>
            ) : (
              <form action={setPlan} className="space-y-3">
                <input type="hidden" name="workspaceId" value={workspace.id} />
                <select name="plan" defaultValue={workspace.planOverride ? plan : "stripe"} aria-label="Plan" className={inputClass}>
                  <option value="stripe">Let Stripe decide</option>
                  {PLAN_IDS.map((id) => (
                    <option key={id} value={id}>
                      {PLANS[id].name} by hand
                    </option>
                  ))}
                </select>
                <p className="text-xs text-fg-4">A plan set by hand stays until you pick Let Stripe decide. Stripe changes are ignored until then.</p>
                <button type="submit" className={buttonClass("shade")}>
                  <CreditCard aria-hidden="true" />
                  Save plan
                </button>
              </form>
            )}
          </Section>

          <Section icon={Ban} title={workspace.suspendedAt ? "Suspended" : "Suspend"}>
            {workspace.suspendedAt ? (
              <form action={unsuspendWorkspace} className="space-y-3">
                <input type="hidden" name="workspaceId" value={workspace.id} />
                <p className="text-sm text-fg-3">Scans and the API stay off until you unsuspend.</p>
                <button type="submit" className={buttonClass("shade")}>
                  <Play aria-hidden="true" />
                  Unsuspend
                </button>
              </form>
            ) : (
              <form action={suspendWorkspace} className="space-y-3">
                <input type="hidden" name="workspaceId" value={workspace.id} />
                <textarea name="reason" required rows={3} maxLength={500} placeholder="Why. The customer sees this." aria-label="Reason" className={inputClass} />
                <p className="text-xs text-fg-4">Stops running and waiting scans now. The API answers 403 until you unsuspend.</p>
                <button type="submit" className={buttonClass("danger")}>
                  <Ban aria-hidden="true" />
                  Suspend workspace
                </button>
              </form>
            )}
          </Section>
        </aside>
      </div>
    </>
  );
}
