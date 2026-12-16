// Sets up Stripe for ScanLantern. Safe to run again: it only adds what's missing.
//   STRIPE_SECRET_KEY=... tsx scripts/stripe-setup.ts [--webhook https://scanlantern.com/api/stripe/webhook --env-file /path/.env]
// Makes one product and monthly price per paid plan (found later by lookup key), the billing portal settings,
// and, with --webhook, the webhook endpoint. The webhook's signing secret is written to the env file, never printed.
import { readFileSync, writeFileSync } from "node:fs";
import Stripe from "stripe";
import { PAID_PLANS, PORTAL_APP, WEBHOOK_EVENTS, lookupKey } from "../src/lib/billing";
import { PLANS, type PlanId } from "../src/lib/plans";

const CENTS = 100;
const LIST_LIMIT = 100;
const OWNER_ONLY = 0o600; // file mode: only the owner can read or write

const productIdOf = (product: string | Stripe.Product | Stripe.DeletedProduct): string => (typeof product === "string" ? product : product.id);

const argAfter = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
};

async function ensurePrice(api: Stripe, plan: PlanId): Promise<Stripe.Price> {
  const info = PLANS[plan];
  const amount = info.priceMonthly * CENTS;
  const [existing] = (await api.prices.list({ lookup_keys: [lookupKey(plan)], active: true, expand: ["data.product"] })).data;
  if (existing && existing.unit_amount === amount) {
    console.log(`price ${plan}: ok (${existing.id})`);
    return existing;
  }
  const productId = existing ? productIdOf(existing.product) : (await api.products.create({ name: `ScanLantern ${info.name}`, metadata: { plan } })).id;
  const price = await api.prices.create({
    product: productId,
    currency: "usd",
    unit_amount: amount,
    recurring: { interval: "month" },
    lookup_key: lookupKey(plan),
    transfer_lookup_key: true,
    metadata: { plan },
  });
  console.log(`price ${plan}: made ${price.id} at $${info.priceMonthly}`);
  return price;
}

async function ensurePortal(api: Stripe, prices: readonly Stripe.Price[]): Promise<void> {
  const existing = (await api.billingPortal.configurations.list({ active: true, limit: LIST_LIMIT })).data.find((config) => config.metadata?.app === PORTAL_APP);
  const products = prices.map((price) => ({ product: productIdOf(price.product), prices: [price.id] }));
  const features: Stripe.BillingPortal.ConfigurationCreateParams.Features = {
    customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id", "name"] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: { enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations", products },
  };
  const business_profile = { headline: "Manage your ScanLantern plan" };
  if (existing) {
    await api.billingPortal.configurations.update(existing.id, { features, business_profile });
    console.log(`portal: updated ${existing.id}`);
    return;
  }
  const made = await api.billingPortal.configurations.create({ features, business_profile, metadata: { app: PORTAL_APP } });
  console.log(`portal: made ${made.id}`);
}

function saveSecret(envFile: string, secret: string): void {
  const lines = readFileSync(envFile, "utf8").split("\n").filter((line) => !line.startsWith("STRIPE_WEBHOOK_SECRET="));
  const kept = lines.at(-1) === "" ? lines.slice(0, -1) : lines;
  writeFileSync(envFile, [...kept, `STRIPE_WEBHOOK_SECRET=${secret}`, ""].join("\n"), { mode: OWNER_ONLY });
}

async function ensureWebhook(api: Stripe, url: string, envFile: string | undefined): Promise<void> {
  const existing = (await api.webhookEndpoints.list({ limit: LIST_LIMIT })).data.find((endpoint) => endpoint.url === url);
  if (existing) {
    await api.webhookEndpoints.update(existing.id, { enabled_events: [...WEBHOOK_EVENTS] });
    console.log(`webhook: ok (${existing.id}); its secret was saved when it was made`);
    return;
  }
  if (!envFile) throw new Error("Pass --env-file so the new webhook's signing secret can be saved.");
  const made = await api.webhookEndpoints.create({ url, enabled_events: [...WEBHOOK_EVENTS], description: "ScanLantern billing" });
  if (!made.secret) throw new Error("Stripe didn't return a signing secret.");
  saveSecret(envFile, made.secret);
  console.log(`webhook: made ${made.id}; signing secret saved to ${envFile}`);
}

async function main(): Promise<void> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Set STRIPE_SECRET_KEY first.");
  const api = new Stripe(key);
  console.log(`mode: ${key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test"}`);
  const prices = await PAID_PLANS.reduce<Promise<readonly Stripe.Price[]>>(async (acc, plan) => [...(await acc), await ensurePrice(api, plan)], Promise.resolve([]));
  await ensurePortal(api, prices);
  const url = argAfter("--webhook");
  if (url) await ensureWebhook(api, url, argAfter("--env-file"));
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
