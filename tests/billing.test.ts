import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { PAID_PLANS, isPaidPlan, lookupKey, planOf } from "../src/lib/billing";
import { messageText, renderMessage } from "../src/lib/email";

/** A subscription with just the fields planOf reads; the rest of Stripe's object isn't needed here. */
const subscription = (status: string, key: string | null): Stripe.Subscription =>
  ({ status, items: { data: [{ price: { lookup_key: key } }] } }) as unknown as Stripe.Subscription; // test stub with only the fields under test

test("each paid plan has its own lookup key", () => {
  assert.deepEqual(PAID_PLANS, ["starter", "pro", "msp"]);
  assert.equal(lookupKey("pro"), "scanlantern_pro_monthly");
  assert.ok(isPaidPlan("msp"));
  assert.ok(!isPaidPlan("free"));
  assert.ok(!isPaidPlan("enterprise"));
});

test("a live subscription gets the plan its price is for", () => {
  assert.equal(planOf(subscription("active", lookupKey("starter"))), "starter");
  assert.equal(planOf(subscription("trialing", lookupKey("pro"))), "pro");
  assert.equal(planOf(subscription("past_due", lookupKey("msp"))), "msp");
});

test("an ended or unpaid subscription falls back to free", () => {
  assert.equal(planOf(subscription("canceled", lookupKey("pro"))), "free");
  assert.equal(planOf(subscription("incomplete", lookupKey("pro"))), "free");
  assert.equal(planOf(subscription("unpaid", lookupKey("pro"))), "free");
  assert.equal(planOf(subscription("active", "someone_elses_price")), "free");
  assert.equal(planOf(subscription("active", null)), "free");
});

test("branded emails escape what users typed and keep a plain-text twin", () => {
  const message = {
    to: "a@example.com",
    subject: "Hi",
    heading: "Welcome <b>Acme</b>",
    lines: ["Your workspace \"Acme & Co\" is ready.", "- Add a target", "- Run a scan", "Done."],
    action: { label: "Open", url: "https://scanlantern.com/app?a=1&b=2" },
  };
  const html = renderMessage(message);
  assert.ok(html.includes("Welcome &lt;b&gt;Acme&lt;/b&gt;"));
  assert.ok(html.includes("&quot;Acme &amp; Co&quot;"));
  assert.ok(html.includes('href="https://scanlantern.com/app?a=1&amp;b=2"'));
  const LISTS = 1;
  assert.equal(html.split("<ul").length - LISTS, LISTS);
  assert.ok(!html.includes("<b>Acme"));
  const text = messageText(message);
  assert.ok(text.includes("- Add a target\n- Run a scan"));
  assert.ok(text.endsWith("Open: https://scanlantern.com/app?a=1&b=2"));
});
