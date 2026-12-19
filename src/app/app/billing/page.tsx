import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, ArrowUpRight, BellRing, Braces, FileScan, Building2, CalendarClock, Check, CircleAlert, CircleCheck, Cpu, CreditCard, DollarSign, Gauge, Gem, Leaf, ListChecks, Minus, MousePointerClick, Network, Palette, Receipt, Rocket, Send, Server, Sparkles, Swords, Target, Upload, Users, type LucideIcon } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, StatStrip, TitleCell, type Column, type StatItem } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { PAGE_ICON } from "@/components/icons";
import { Notice, buttonClass } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { billingReady } from "@/lib/billing";
import { sql } from "@/lib/db";
import { PLANS, PLAN_IDS, PORT_DEPTH_LABEL, SCHEDULE_LABEL, fastestSchedule, fileSizeLabel, planFor, type Plan, type PlanId } from "@/lib/plans";
import { fileQuota } from "@/lib/file-scans";
import { clientCount, familyTargetCount, seatsUsed } from "@/lib/teams";
import { choosePlan, openPortal } from "./actions";

/** Where a plan's alerts can go, in a few words. */
function alertReach(kinds: readonly string[]): string {
  if (kinds.includes("webhook")) return "Chat + webhooks";
  return kinds.includes("slack") ? "Slack, Teams" : "Email";
}

export const metadata: Metadata = { title: "Billing" };

const OK_TEXT: Readonly<Record<string, string>> = {
  paid: "Payment done. Your new plan turns on as soon as Stripe confirms it, usually within a few seconds.",
  switched: "Plan changed. Stripe adds the difference to your next invoice.",
};

interface Billing {
  readonly customer: boolean;
  readonly status: string | null;
  readonly periodEnd: Date | null;
  readonly cancelAtEnd: boolean;
}

const dateText = (date: Date): string => date.toLocaleDateString("en-US", { dateStyle: "long" });

function StatusChip({ billing }: { readonly billing: Billing }): ReactNode {
  if (billing.status === "past_due") {
    return (
      <span className="sl-chip sl-chip--high">
        <CircleAlert aria-hidden="true" />
        Payment failed
      </span>
    );
  }
  if (billing.cancelAtEnd) {
    return (
      <span className="sl-chip sl-chip--lamp">
        <CalendarClock aria-hidden="true" />
        Ends {billing.periodEnd ? dateText(billing.periodEnd) : "soon"}
      </span>
    );
  }
  if (billing.status === "active" || billing.status === "trialing") {
    return (
      <span className="sl-chip sl-chip--ok">
        <CircleCheck aria-hidden="true" />
        Active
      </span>
    );
  }
  return null;
}

const Yes = ({ on }: { readonly on: boolean }): ReactNode =>
  on ? <Check size={16} aria-label="Yes" className="inline text-ok" /> : <Minus size={16} aria-label="No" className="inline text-fg-6" />;

function PlanButton({ id, current, canPay, hasPaidPlan, ready }: { readonly id: PlanId; readonly current: PlanId; readonly canPay: boolean; readonly hasPaidPlan: boolean; readonly ready: boolean }): ReactNode {
  if (id === current) {
    return (
      <span className={`${buttonClass("ghost")} pointer-events-none w-full`}>
        <CircleCheck aria-hidden="true" />
        Your plan
      </span>
    );
  }
  if (id === "free") {
    return hasPaidPlan && canPay ? (
      <form action={openPortal}>
        <button type="submit" className={`${buttonClass("ghost")} w-full`}>
          Cancel in billing
        </button>
      </form>
    ) : null;
  }
  const up = PLAN_IDS.indexOf(id) > PLAN_IDS.indexOf(current);
  return (
    <form action={choosePlan}>
      <input type="hidden" name="plan" value={id} />
      <button type="submit" disabled={!canPay || !ready} className={`${buttonClass(up ? "primary" : "shade")} w-full`}>
        {up ? <Sparkles aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
        {up ? `Upgrade to ${PLANS[id].name}` : `Switch to ${PLANS[id].name}`}
      </button>
    </form>
  );
}

interface Feature {
  readonly label: string;
  readonly icon: LucideIcon;
  readonly value: (plan: Plan) => ReactNode;
}

const countOrNo = (count: number): ReactNode => (count ? count : <Yes on={false} />);

const FEATURES: readonly Feature[] = [
  { label: "Price", icon: CreditCard, value: (plan) => <span className="font-semibold text-fg-1">${plan.priceMonthly}<span className="font-normal text-fg-4"> /mo</span></span> },
  { label: "Targets", icon: Target, value: (plan) => plan.maxTargets },
  { label: "Fastest scans", icon: CalendarClock, value: (plan) => fastestLabel(plan) },
  { label: "Port scan", icon: Network, value: (plan) => PORT_DEPTH_LABEL[plan.ports] },
  { label: "OpenVAS", icon: Server, value: (plan) => <Yes on={plan.openvas} /> },
  { label: "Attack, API, login", icon: Swords, value: (plan) => <Yes on={plan.attack} /> },
  { label: "Internal agents", icon: Cpu, value: (plan) => countOrNo(plan.agents) },
  { label: "Nessus import", icon: Upload, value: (plan) => <Yes on={plan.nessus} /> },
  { label: "Alerts to", icon: BellRing, value: (plan) => alertReach(plan.alertKinds) },
  { label: "File scans a month", icon: FileScan, value: (plan) => `${plan.fileScans.toLocaleString("en-US")}, ${fileSizeLabel(plan.fileMb)} each` },
  { label: "API", icon: Braces, value: (plan) => <Yes on={plan.api} /> },
  { label: "Emailed reports", icon: Send, value: (plan) => countOrNo(plan.reportSchedules) },
  { label: "Your own branding", icon: Palette, value: (plan) => <Yes on={plan.whiteLabel} /> },
  { label: "People per workspace", icon: Users, value: (plan) => plan.seats },
  { label: "Client workspaces", icon: Building2, value: (plan) => countOrNo(plan.clients) },
];

function fastestLabel(plan: Plan): string {
  const fastest = fastestSchedule(plan);
  return fastest ? SCHEDULE_LABEL[fastest] : "Manual";
}

const PLAN_ICON: Readonly<Record<PlanId, LucideIcon>> = { free: Leaf, starter: Rocket, pro: Gem, msp: Building2 };

interface Choice {
  readonly current: PlanId;
  readonly canPay: boolean;
  readonly hasPaidPlan: boolean;
  readonly ready: boolean;
}

function PlanSheet({ choice }: { readonly choice: Choice }): ReactNode {
  const columns: readonly Column[] = [
    { label: "Feature", icon: ListChecks },
    ...PLAN_IDS.map((id): Column => ({ label: id === choice.current ? `${PLANS[id].name} (yours)` : PLANS[id].name, icon: PLAN_ICON[id], align: "center", width: "17%" })),
  ];
  return (
    <Sheet columns={columns} label="Plans" minWidth="860px">
      {FEATURES.map((feature) => (
        <tr key={feature.label}>
          <TitleCell icon={feature.icon}>{feature.label}</TitleCell>
          {PLAN_IDS.map((id) => (
            <Cell key={id} align="center">
              <span className={id === choice.current ? "font-medium text-fg-1" : "text-fg-2"}>{feature.value(PLANS[id])}</span>
            </Cell>
          ))}
        </tr>
      ))}
      <tr>
        <Cell muted>
          <span className="inline-flex items-center gap-2">
            <MousePointerClick size={15} aria-hidden="true" />
            Choose
          </span>
        </Cell>
        {PLAN_IDS.map((id) => (
          <Cell key={id} align="center">
            <PlanButton id={id} {...choice} />
          </Cell>
        ))}
      </tr>
    </Sheet>
  );
}

/** A client workspace shares its MSP's plan, so there is nothing to pay here. */
function ClientBilling({ name, plan }: { readonly name: string; readonly plan: string }): ReactNode {
  return (
    <>
      <PageTitle title="Billing" icon={PAGE_ICON.billing}>
        This client workspace uses the {plan} plan of {name}.
      </PageTitle>
      <Notice>Billing, plan changes and invoices are handled in {name}. Its targets limit counts this workspace too.</Notice>
    </>
  );
}

const ofLimit = (used: number, limit: number): string => `${used.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")}`;

export default async function BillingPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const { workspace } = await requireWorkspace();
  if (workspace.parentId) return <ClientBilling name={workspace.parentName ?? "your MSP workspace"} plan={planFor(workspace.plan).name} />;
  const [row] = await sql`select plan, stripe_customer_id, billing_status, billing_period_end, billing_cancel_at_end from workspaces where id = ${workspace.id}`;
  const billing: Billing = { customer: Boolean(row.stripe_customer_id), status: row.billing_status, periodEnd: row.billing_period_end, cancelAtEnd: row.billing_cancel_at_end };
  const plan = planFor(String(row.plan));
  const current = PLAN_IDS.find((id) => PLANS[id] === plan) ?? "free";
  const canPay = workspace.role === "owner" || workspace.role === "admin";
  const ready = billingReady();
  const [targets, seats, files, clients] = await Promise.all([familyTargetCount(workspace.id), seatsUsed(workspace.id), fileQuota(workspace.id, plan), clientCount(workspace.id)]);
  const usage: readonly StatItem[] = [
    { label: "Targets", value: ofLimit(targets, plan.maxTargets), icon: Target, href: "/app/targets", tone: targets >= plan.maxTargets ? "high" : undefined },
    { label: "People", value: ofLimit(seats, plan.seats), icon: Users, href: "/app/team", tone: seats >= plan.seats ? "high" : undefined, sub: "Counting open invites" },
    { label: "File scans this month", value: ofLimit(files.used, files.limit), icon: FileScan, tone: files.used >= files.limit ? "high" : undefined },
    ...(plan.clients ? [{ label: "Client workspaces", value: ofLimit(clients, plan.clients), icon: Building2, href: "/app/clients" }] : []),
  ];
  const portal = billing.customer && canPay && ready;
  return (
    <>
      <PageTitle
        title="Billing"
        icon={PAGE_ICON.billing}
        action={
          portal ? (
            <form action={openPortal}>
              <button type="submit" className={buttonClass("shade")}>
                <Receipt aria-hidden="true" />
                Card, invoices and cancel
              </button>
            </form>
          ) : undefined
        }
      >
        Pick the plan that fits. Stripe handles your card, receipts and invoices.
      </PageTitle>
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      {ready ? null : (
        <div className="mb-8">
          <Notice kind="lamp">Online payments aren&apos;t switched on yet. Email hello@scanlantern.com and we&apos;ll upgrade you by hand.</Notice>
        </div>
      )}
      {canPay ? null : (
        <div className="mb-8">
          <Notice>Only an owner or admin of this workspace can change its plan.</Notice>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Section icon={CreditCard} title="Your plan">
          <Props>
            <Prop icon={PLAN_ICON[current]} label="Plan">
              <span className="font-semibold text-fg-1">{plan.name}</span>
            </Prop>
            <Prop icon={Activity} label="Status">
              <StatusChip billing={billing} />
            </Prop>
            <Prop icon={DollarSign} label="Price">${plan.priceMonthly} a month</Prop>
            <Prop icon={CalendarClock} label={billing.cancelAtEnd ? "Ends" : "Renews"}>
              {billing.periodEnd && current !== "free" ? dateText(billing.periodEnd) : null}
            </Prop>
          </Props>
        </Section>
        <Section icon={Gauge} title="Usage">
          <StatStrip items={usage} />
        </Section>
      </div>

      <div className="mt-8">
        <Section icon={Sparkles} title="Plans" meta="Prices in US dollars">
          <PlanSheet choice={{ current, canPay, hasPaidPlan: current !== "free" && billing.customer, ready }} />
        </Section>
        <p className="mt-3 text-[13px] text-fg-4">Upgrades start right away; Stripe charges the difference for the rest of the month.</p>
      </div>
    </>
  );
}
