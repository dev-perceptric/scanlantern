import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, AlertTriangle, Building2, Clock, CreditCard, DollarSign, Hourglass, Layers, ListChecks, Radar, ShieldAlert, User, UserPlus, Users } from "lucide-react";
import { Cell, Section, Sheet, StatStrip, TitleCell, type Column } from "@/components/app/Kit";
import { PageTitle } from "@/components/app/PageTitle";
import { timeAgo } from "@/components/ui";
import { overview, requireAdmin, staffAudit } from "@/lib/admin";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Overview" };

const RECENT_ACTIONS = 15;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const PLAN_COLUMNS: readonly Column[] = [
  { label: "Plan", icon: Layers },
  { label: "Workspaces", icon: Building2, align: "right", width: "140px" },
  { label: "Paying", icon: CreditCard, align: "right", width: "140px" },
  { label: "Monthly", icon: DollarSign, align: "right", width: "160px" },
];

const ACTION_COLUMNS: readonly Column[] = [
  { label: "Action", icon: Activity },
  { label: "Workspace", icon: Building2 },
  { label: "Staff", icon: User },
  { label: "When", icon: Clock, width: "140px" },
];

export default async function AdminOverview(): Promise<ReactNode> {
  await requireAdmin();
  const [stats, actions] = await Promise.all([overview(), staffAudit(RECENT_ACTIONS)]);
  const mrr = stats.plans.reduce((sum, plan) => sum + plan.monthly, 0);
  return (
    <>
      <PageTitle title="Overview" icon={Activity}>
        Everyone on ScanLantern, right now. Revenue counts Stripe subscriptions only, not plans set by hand.
      </PageTitle>
      <div className="space-y-8">
        <StatStrip
          items={[
            { label: "Sign-ups, 7 days", value: stats.signups7, icon: UserPlus, sub: `${stats.signups30} in 30 days` },
            { label: "Paying workspaces", value: stats.paying, icon: CreditCard, href: "/admin/workspaces?filter=paying", sub: `of ${stats.workspaces} workspaces` },
            { label: "Monthly revenue", value: money.format(mrr), icon: DollarSign, sub: "list price" },
            { label: "Suspended", value: stats.suspended, icon: AlertTriangle, tone: "high", href: "/admin/workspaces?filter=suspended" },
          ]}
        />
        <StatStrip
          items={[
            { label: "Scans today", value: stats.scansToday, icon: Radar, href: "/admin/scans?filter=all" },
            { label: "Failed today", value: stats.failedToday, icon: AlertTriangle, tone: "critical", href: "/admin/scans?filter=failed" },
            { label: "Running", value: stats.running, icon: Activity, tone: "lamp", href: "/admin/scans" },
            { label: "Waiting", value: stats.queued, icon: Hourglass, href: "/admin/scans" },
            { label: "Open abuse reports", value: stats.openAbuse, icon: ShieldAlert, tone: "critical", href: "/admin/abuse" },
          ]}
        />
        <Section icon={Layers} title="Plans" meta={`${stats.users} people in all`}>
          <Sheet columns={PLAN_COLUMNS} label="Workspaces by plan">
            {stats.plans.map((plan) => (
              <tr key={plan.plan}>
                <TitleCell icon={Layers} sub={PLANS[plan.plan].priceMonthly ? `${money.format(PLANS[plan.plan].priceMonthly)} a month` : "Free"}>
                  {PLANS[plan.plan].name}
                </TitleCell>
                <Cell num align="right">{plan.workspaces}</Cell>
                <Cell num align="right">{plan.paying}</Cell>
                <Cell num align="right">{money.format(plan.monthly)}</Cell>
              </tr>
            ))}
          </Sheet>
        </Section>
        <Section icon={ListChecks} title="Recent staff actions" meta={<Link href="/admin/workspaces" className="sl-link text-xs">Find a workspace</Link>}>
          <Sheet columns={ACTION_COLUMNS} label="Recent staff actions" empty={actions.length ? undefined : "No staff actions yet."}>
            {actions.map((row) => (
              <tr key={row.id}>
                <Cell mono>{row.action}</Cell>
                <Cell>{row.workspaceId ? <Link className="sl-link" href={`/admin/workspaces/${row.workspaceId}`}>{row.workspace}</Link> : <span className="text-fg-4">Everyone</span>}</Cell>
                <Cell muted>{row.who ?? "Script"}</Cell>
                <Cell muted>{timeAgo(row.at)}</Cell>
              </tr>
            ))}
          </Sheet>
        </Section>
      </div>
    </>
  );
}
