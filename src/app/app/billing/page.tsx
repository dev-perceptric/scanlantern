import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowUpRight, BellRing, Braces, FileScan, Building2, CalendarClock, Check, CircleAlert, CircleCheck, Cpu, CreditCard, Minus, Network, Palette, Receipt, Send, Server, Sparkles, Swords, Target, Upload, Users, type LucideIcon } from "lucide-react";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { PAGE_ICON } from "@/components/icons";
import { IconTile, Notice, SectionTitle, buttonClass, panelClass } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { billingReady } from "@/lib/billing";
import { sql } from "@/lib/db";
import { PLANS, PLAN_IDS, PORT_DEPTH_LABEL, SCHEDULE_LABEL, fastestSchedule, planFor, type PlanId } from "@/lib/plans";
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

function Row({ icon: Icon, label, children }: { readonly icon: LucideIcon; readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line pt-2.5">
      <dt className="flex shrink-0 items-center gap-2 whitespace-nowrap text-fg-4">
        <Icon size={15} aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-right text-fg-1">{children}</dd>
    </div>
  );
}

const Yes = ({ on }: { readonly on: boolean }): ReactNode =>
  on ? <Check size={17} aria-label="Yes" className="ml-auto text-ok" /> : <Minus size={17} aria-label="No" className="ml-auto text-fg-6" />;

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

function PlanCard(props: { readonly id: PlanId; readonly current: PlanId; readonly canPay: boolean; readonly hasPaidPlan: boolean; readonly ready: boolean }): ReactNode {
  const plan = PLANS[props.id];
  const fastest = fastestSchedule(plan);
  const isCurrent = props.id === props.current;
  return (
    <div className={`flex flex-col ${isCurrent ? "sl-card sl-card--featured" : "sl-card"}`}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-fg-1">{plan.name}</span>
        {isCurrent ? <span className="text-sm font-semibold text-lamp-ink">Current</span> : null}
      </div>
      <p className="title-2 mt-3 text-fg-1">
        ${plan.priceMonthly}
        <span className="small text-fg-4"> a month</span>
      </p>
      <dl className="mt-5 mb-6 space-y-2.5 text-sm">
        <Row icon={Target} label="Targets">
          {plan.maxTargets}
        </Row>
        <Row icon={CalendarClock} label="Fastest scans">
          {fastest ? SCHEDULE_LABEL[fastest] : "Manual"}
        </Row>
        <Row icon={Network} label="Port scan">
          {PORT_DEPTH_LABEL[plan.ports]}
        </Row>
        <Row icon={Server} label="OpenVAS">
          <Yes on={plan.openvas} />
        </Row>
        <Row icon={Swords} label="Attack, API, login">
          <Yes on={plan.attack} />
        </Row>
        <Row icon={Cpu} label="Internal agents">
          {plan.agents ? plan.agents : <Yes on={false} />}
        </Row>
        <Row icon={Upload} label="Nessus import">
          <Yes on={plan.nessus} />
        </Row>
        <Row icon={BellRing} label="Alerts to">
          {alertReach(plan.alertKinds)}
        </Row>
        <Row icon={FileScan} label="File scans a month">
          {plan.fileScans.toLocaleString("en-US")}, up to {plan.fileMb} MB each
        </Row>
        <Row icon={Braces} label="API">
          <Yes on={plan.api} />
        </Row>
        <Row icon={Send} label="Emailed reports">
          {plan.reportSchedules ? plan.reportSchedules : <Yes on={false} />}
        </Row>
        <Row icon={Palette} label="Your own branding">
          <Yes on={plan.whiteLabel} />
        </Row>
        <Row icon={Users} label="People per workspace">
          {plan.seats}
        </Row>
        <Row icon={Building2} label="Client workspaces">
          {plan.clients ? plan.clients : <Yes on={false} />}
        </Row>
      </dl>
      <div className="mt-auto">
        <PlanButton {...props} />
      </div>
    </div>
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
  const renews = billing.periodEnd && !billing.cancelAtEnd && current !== "free" ? `Renews on ${dateText(billing.periodEnd)}.` : "";
  return (
    <>
      <PageTitle title="Billing" icon={PAGE_ICON.billing}>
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

      <section className={`sl-glow mb-10 flex flex-wrap items-center gap-6 overflow-hidden p-6 [--glow-x:0%] [--glow-y:0%] sm:p-8 ${panelClass}`}>
        <IconTile icon={CreditCard} tone="lamp" size="l" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <p className="title-3 text-fg-1">{plan.name} plan</p>
            <StatusChip billing={billing} />
          </div>
          <p className="mt-1 text-fg-3">
            ${plan.priceMonthly} a month. {renews}
          </p>
        </div>
        {billing.customer && canPay && ready ? (
          <form action={openPortal}>
            <button type="submit" className={buttonClass("shade")}>
              <Receipt aria-hidden="true" />
              Card, invoices and cancel
            </button>
          </form>
        ) : null}
      </section>

      <SectionTitle icon={Sparkles}>Plans</SectionTitle>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {PLAN_IDS.map((id) => (
          <PlanCard key={id} id={id} current={current} canPay={canPay} hasPaidPlan={current !== "free" && billing.customer} ready={ready} />
        ))}
      </div>
      <p className="mt-6 text-sm text-fg-4">Prices are in US dollars. Upgrades start right away; Stripe charges the difference for the rest of the month.</p>
    </>
  );
}
