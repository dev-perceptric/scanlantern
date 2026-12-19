// Billing with Stripe. Stripe owns subscriptions and card details; we copy the plan from its webhooks.
import Stripe from "stripe";
import { sql } from "./db";
import { appUrl, sendMessage } from "./email";
import { PLANS, PLAN_IDS, fastestSchedule, type PlanId } from "./plans";

export const PAID_PLANS: readonly PlanId[] = PLAN_IDS.filter((id) => id !== "free");

/** Each paid plan's monthly price in Stripe has this lookup key, so no price IDs live in settings. */
export const lookupKey = (plan: PlanId): string => `scanlantern_${plan}_monthly`;

/** Statuses that keep the paid plan. Past due keeps it while Stripe retries the card. */
const PAID_STATUSES: ReadonlySet<string> = new Set(["active", "trialing", "past_due"]);

const MS_PER_SECOND = 1000;
const LIST_LIMIT = 100;

/** The Stripe events the webhook listens for. */
export const WEBHOOK_EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.payment_failed"] as const;

/** Marks the billing portal settings made by scripts/stripe-setup.ts. */
export const PORTAL_APP = "scanlantern";

/** The portal settings to open, or undefined to use the account's default ones. */
export async function portalConfiguration(api: Stripe): Promise<string | undefined> {
  const configs = await api.billingPortal.configurations.list({ active: true, limit: LIST_LIMIT });
  return configs.data.find((config) => config.metadata?.app === PORTAL_APP)?.id;
}

let client: Stripe | undefined;

/** The Stripe client, or undefined when STRIPE_SECRET_KEY isn't set yet. */
export function stripe(): Stripe | undefined {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return undefined;
  client ??= new Stripe(key, { appInfo: { name: "ScanLantern" } });
  return client;
}

export const billingReady = (): boolean => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

export const isPaidPlan = (value: string): value is PlanId => (PAID_PLANS as readonly string[]).includes(value);

/** The active monthly price for a paid plan. */
export async function priceFor(api: Stripe, plan: PlanId): Promise<Stripe.Price> {
  const prices = await api.prices.list({ lookup_keys: [lookupKey(plan)], active: true, limit: 1 });
  const price = prices.data[0];
  if (!price) throw new Error(`No Stripe price with lookup key ${lookupKey(plan)}. Run scripts/stripe-setup.ts.`);
  return price;
}

const planFromLookup = (key: string | null | undefined): PlanId | undefined => PAID_PLANS.find((plan) => lookupKey(plan) === key);

/** The plan a subscription pays for, or free when it has ended or never got paid. */
export function planOf(subscription: Stripe.Subscription): PlanId {
  if (!PAID_STATUSES.has(subscription.status)) return "free";
  return planFromLookup(subscription.items.data[0]?.price.lookup_key) ?? "free";
}

/** Targets past the plan's limit stop their schedules, and schedules the plan doesn't offer move to its fastest allowed one. */
export async function applyPlanLimits(workspaceId: string, plan: PlanId): Promise<void> {
  const limits = PLANS[plan];
  const fallback = fastestSchedule(limits) ?? "off";
  // An MSP workspace shares its plan with its clients, so the limits cover all of them.
  const family = sql`(select id from workspaces where id = ${workspaceId} or parent_id = ${workspaceId})`;
  await sql`update workspaces set plan = ${plan} where parent_id = ${workspaceId}`;
  await sql`
    update targets set schedule = ${fallback}
    where workspace_id in ${family} and schedule not in ${sql([...limits.schedules])}`;
  await sql`
    update targets set schedule = 'off', next_run_at = null
    where workspace_id in ${family} and id not in (
      select id from targets where workspace_id in ${family} and agent_id is null order by created_at limit ${limits.maxTargets})
      and agent_id is null and schedule <> 'off'`;
}

async function ownerEmail(workspaceId: string): Promise<string | undefined> {
  const [row] = await sql`
    select u.email from memberships m join users u on u.id = m.user_id
    where m.workspace_id = ${workspaceId} and m.role = 'owner' order by m.created_at limit 1`;
  return row ? String(row.email) : undefined;
}

async function workspaceForSubscription(subscription: Stripe.Subscription): Promise<string | undefined> {
  const customer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const [row] = await sql`select id from workspaces where stripe_customer_id = ${customer}`;
  if (row) return String(row.id);
  const fromMeta = subscription.metadata.workspace_id;
  if (!fromMeta) return undefined;
  const [linked] = await sql`update workspaces set stripe_customer_id = ${customer} where id = ${fromMeta} and stripe_customer_id is null returning id`;
  return linked ? String(linked.id) : undefined;
}

async function tellOwner(workspaceId: string, from: PlanId, to: PlanId): Promise<void> {
  const email = await ownerEmail(workspaceId);
  if (!email || from === to) return;
  const plan = PLANS[to];
  const lines =
    to === "free"
      ? ["Your paid plan has ended, so your workspace is on the Free plan now.", "Your targets and findings are still here. Scans beyond the Free plan's limits are paused until you pick a plan again."]
      : [`Your workspace is on the ${plan.name} plan now: up to ${plan.maxTargets} targets, full port scans, OpenVAS, attack and login scans, ${plan.agents} internal agent${plan.agents === 1 ? "" : "s"} and Nessus import.`, "Stripe emails your receipts. You can change or cancel the plan any time from Billing."];
  await sendMessage({
    to: email,
    subject: to === "free" ? "Your ScanLantern plan ended" : `You're on ScanLantern ${plan.name}`,
    heading: to === "free" ? "You're on the Free plan now" : `Welcome to ${plan.name}`,
    lines,
    action: { label: to === "free" ? "Pick a plan" : "Open ScanLantern", url: appUrl(to === "free" ? "/app/billing" : "/app") },
  });
}

const lockedPlan = (value: string): PlanId => (isPaidPlan(value) ? value : "free");

/** Copies a subscription's state onto its workspace, and applies the new plan's limits when the plan changes. */
export async function syncSubscription(subscription: Stripe.Subscription): Promise<void> {
  const workspaceId = await workspaceForSubscription(subscription);
  if (!workspaceId) {
    console.error(`[billing] no workspace for subscription ${subscription.id}`);
    return;
  }
  const [before] = await sql`select plan, plan_override, stripe_subscription_id from workspaces where id = ${workspaceId}`;
  if (before.stripe_subscription_id && before.stripe_subscription_id !== subscription.id && subscription.status === "canceled") return; // an older subscription ending
  // Staff set this plan by hand for a deal. Stripe can't change it until they clear the override.
  const locked = before.plan_override ? String(before.plan_override) : null;
  const plan = locked ? lockedPlan(locked) : planOf(subscription);
  const periodEnd = subscription.items.data[0]?.current_period_end;
  await sql`
    update workspaces set plan = ${plan}, stripe_subscription_id = ${subscription.id}, billing_status = ${subscription.status},
      billing_period_end = ${periodEnd ? new Date(periodEnd * MS_PER_SECOND) : null}, billing_cancel_at_end = ${subscription.cancel_at_period_end}
    where id = ${workspaceId}`;
  const previous = String(before.plan);
  const from: PlanId = isPaidPlan(previous) ? previous : "free";
  if (from === plan) return;
  await applyPlanLimits(workspaceId, plan);
  await sql`insert into audit_log (workspace_id, action, detail) values (${workspaceId}, 'billing.plan', ${sql.json({ from, to: plan })})`;
  await tellOwner(workspaceId, from, plan);
}

async function paymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const customer = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  if (!customer) return;
  const [row] = await sql`select id from workspaces where stripe_customer_id = ${customer}`;
  const email = row ? await ownerEmail(String(row.id)) : undefined;
  if (!email) return;
  await sendMessage({
    to: email,
    subject: "Your ScanLantern payment didn't go through",
    heading: "Your payment didn't go through",
    lines: ["We couldn't charge your card for ScanLantern. Stripe will try again over the next few days, and your plan keeps working until then.", "Update your card to keep your scans running."],
    action: { label: "Update your card", url: appUrl("/app/billing") },
  });
}

/** Handles one verified Stripe event. Returns false when the event was already handled. */
export async function handleEvent(api: Stripe, event: Stripe.Event): Promise<boolean> {
  const [seen] = await sql`select 1 from stripe_events where id = ${event.id}`;
  if (seen) return false;
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
    if (session.client_reference_id && customer) {
      await sql`update workspaces set stripe_customer_id = ${customer} where id = ${session.client_reference_id} and (stripe_customer_id is null or stripe_customer_id = ${customer})`;
    }
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (subscriptionId) await syncSubscription(await api.subscriptions.retrieve(subscriptionId));
  }
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    await syncSubscription(event.data.object);
  }
  if (event.type === "invoice.payment_failed") await paymentFailed(event.data.object);
  await sql`insert into stripe_events (id, type) values (${event.id}, ${event.type}) on conflict do nothing`;
  return true;
}
