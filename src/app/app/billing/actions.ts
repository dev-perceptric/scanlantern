"use server";

import { redirect } from "next/navigation";
import { audit, requireWorkspace, type Role } from "@/lib/auth";
import { isPaidPlan, portalConfiguration, priceFor, stripe } from "@/lib/billing";
import { sql } from "@/lib/db";
import { appUrl } from "@/lib/email";

const BILLING_ROLES: ReadonlySet<Role> = new Set(["owner", "admin"]);
const LIVE_STATUSES: ReadonlySet<string> = new Set(["active", "trialing", "past_due"]);

function back(error: string): never {
  redirect(`/app/billing?${new URLSearchParams({ error }).toString()}`);
}

async function billingWorkspace(): Promise<{ readonly userId: string; readonly email: string; readonly workspaceId: string; readonly name: string }> {
  const { user, workspace } = await requireWorkspace();
  if (!BILLING_ROLES.has(workspace.role)) back("Only an owner or admin can change billing.");
  if (workspace.parentId) back(`Billing for this client is handled in ${workspace.parentName ?? "the MSP workspace"}.`);
  return { userId: user.id, email: user.email, workspaceId: workspace.id, name: workspace.name };
}

/** Starts Stripe Checkout for a paid plan, or switches an existing subscription to the new plan right away with prorated charges. */
export async function choosePlan(form: FormData): Promise<void> {
  const api = stripe();
  if (!api) back("Online payments aren't switched on yet. Email hello@scanlantern.com to upgrade.");
  const plan = String(form.get("plan") ?? "");
  if (!isPaidPlan(plan)) back("Pick a plan.");
  const { userId, email, workspaceId, name } = await billingWorkspace();
  const [row] = await sql`select stripe_customer_id, stripe_subscription_id, billing_status from workspaces where id = ${workspaceId}`;
  const price = await priceFor(api, plan);
  if (row.stripe_subscription_id && LIVE_STATUSES.has(String(row.billing_status))) {
    const subscription = await api.subscriptions.retrieve(String(row.stripe_subscription_id));
    const item = subscription.items.data[0];
    if (!item) back("We couldn't read your subscription. Open billing and try again.");
    await api.subscriptions.update(subscription.id, { items: [{ id: item.id, price: price.id }], proration_behavior: "create_prorations", cancel_at_period_end: false });
    await audit(workspaceId, userId, "billing.switch", { plan });
    redirect("/app/billing?ok=switched");
  }
  const customer = row.stripe_customer_id
    ? String(row.stripe_customer_id)
    : (await api.customers.create({ email, name, metadata: { workspace_id: workspaceId } })).id;
  if (!row.stripe_customer_id) await sql`update workspaces set stripe_customer_id = ${customer} where id = ${workspaceId}`;
  const session = await api.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: workspaceId,
    line_items: [{ price: price.id, quantity: 1 }],
    subscription_data: { metadata: { workspace_id: workspaceId } },
    allow_promotion_codes: true,
    success_url: appUrl("/app/billing?ok=paid"),
    cancel_url: appUrl("/app/billing"),
  });
  await audit(workspaceId, userId, "billing.checkout", { plan });
  if (!session.url) back("Stripe didn't return a checkout page. Try again.");
  redirect(session.url);
}

/** Opens the Stripe billing portal: change card, see invoices, cancel. */
export async function openPortal(): Promise<void> {
  const api = stripe();
  if (!api) back("Online payments aren't switched on yet.");
  const { workspaceId } = await billingWorkspace();
  const [row] = await sql`select stripe_customer_id from workspaces where id = ${workspaceId}`;
  if (!row.stripe_customer_id) back("You don't have a paid plan yet.");
  const session = await api.billingPortal.sessions.create({ customer: String(row.stripe_customer_id), configuration: await portalConfiguration(api), return_url: appUrl("/app/billing") });
  redirect(session.url);
}
