import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { bodyFor, checkHookUrl, headline, signWebhook, slackEscape, toEmail, toSlack, toTeams, toWebhook } from "../src/lib/alert-format";
import { MAX_ALERT_ITEMS, forChannel, meetsSeverity, type AlertEvent, type AlertItem } from "../src/lib/alert-types";
import { PLANS } from "../src/lib/plans";

const item = (severity: AlertItem["severity"], title: string): AlertItem => ({ severity, title, detail: "example.com:443", url: null });

const event = (overrides: Partial<AlertEvent> = {}): AlertEvent => ({
  type: "finding.new",
  targetId: "t1",
  host: "example.com",
  tags: ["Acme"],
  items: [item("critical", "Old OpenSSL"), item("high", "Admin panel open"), item("medium", "Missing header"), item("low", "Server banner")],
  url: "https://scanlantern.com/app/findings?target=t1",
  note: null,
  at: "2026-12-16T00:00:00.000Z",
  ...overrides,
});

const EXTRA = 5;
const STAMP = 1_700_000_000;

const channel = { minSeverity: "high" as const, tag: null, events: ["finding.new", "subdomain.new"] };

test("meetsSeverity keeps items at or above the line, and items with no severity", () => {
  assert.equal(meetsSeverity(item("critical", "a"), "high"), true);
  assert.equal(meetsSeverity(item("high", "a"), "high"), true);
  assert.equal(meetsSeverity(item("medium", "a"), "high"), false);
  assert.equal(meetsSeverity(item(null, "new.example.com"), "critical"), true);
});

test("forChannel filters by event, severity and tag", () => {
  assert.deepEqual(forChannel(event(), channel)?.items.map((entry) => entry.title), ["Old OpenSSL", "Admin panel open"]);
  assert.equal(forChannel(event({ type: "finding.fixed" }), channel), null, "event the channel didn't pick");
  assert.equal(forChannel(event({ items: [item("low", "x")] }), channel), null, "nothing left after the severity filter");
  assert.ok(forChannel(event(), { ...channel, tag: "acme" }), "tags match without case");
  assert.equal(forChannel(event(), { ...channel, tag: "Globex" }), null);
  assert.ok(forChannel(event({ type: "scan.failed", items: [] }), { ...channel, events: ["scan.failed"] }), "failed scans need no items");
  assert.ok(forChannel(event({ type: "test", tags: [] }), { ...channel, events: ["scan.failed"], tag: "Globex" }), "tests always go through");
});

test("headline reads well for one and many", () => {
  assert.equal(headline(event({ items: [item("high", "a")] })), "1 new problem on example.com");
  assert.equal(headline(event()), "4 new problems on example.com");
  assert.equal(headline(event({ type: "subdomain.new", items: [item(null, "a"), item(null, "b")] })), "2 new subdomains under example.com");
  assert.equal(headline(event({ type: "scan.failed", items: [] })), "A scan of example.com failed");
});

test("slackEscape escapes the three markup characters", () => {
  assert.equal(slackEscape("<script> & <@U123>"), "&lt;script&gt; &amp; &lt;@U123&gt;");
});

test("toSlack escapes titles, links the button and caps the list", () => {
  const many = Array.from({ length: MAX_ALERT_ITEMS + EXTRA }, (_, index) => item("high", `Bug <${index}>`));
  const body = JSON.stringify(toSlack(event({ items: many })));
  assert.ok(body.includes("Bug &lt;0&gt;"));
  assert.ok(!body.includes("Bug <0>"));
  assert.ok(body.includes(`and ${EXTRA} more`));
  assert.ok(body.includes("https://scanlantern.com/app/findings?target=t1"));
});

test("toTeams builds an Adaptive Card with an open-URL action", () => {
  const card = toTeams(event()) as { attachments: { contentType: string; content: { type: string; actions: { type: string; url: string }[] } }[] }; // test reads the known shape
  assert.equal(card.attachments[0].contentType, "application/vnd.microsoft.card.adaptive");
  assert.equal(card.attachments[0].content.type, "AdaptiveCard");
  assert.equal(card.attachments[0].content.actions[0].type, "Action.OpenUrl");
});

test("toWebhook and bodyFor carry the delivery id and the event", () => {
  const body = JSON.parse(bodyFor("webhook", event(), "d1", "w1")) as { id: string; type: string; workspace_id: string; data: { items: unknown[] } }; // test reads the known shape
  assert.equal(body.id, "d1");
  assert.equal(body.type, "finding.new");
  assert.equal(body.workspace_id, "w1");
  assert.equal(body.data.items.length, event().items.length);
  assert.deepEqual(toWebhook(event(), "d1", "w1").created_at, "2026-12-16T00:00:00.000Z");
});

test("signWebhook is an HMAC of time.body that a receiver can check", () => {
  const signature = signWebhook("whsec_test", STAMP, '{"a":1}');
  const expected = createHmac("sha256", "whsec_test").update(`${STAMP}.{"a":1}`).digest("hex");
  assert.equal(signature, `t=${STAMP},v1=${expected}`);
  assert.notEqual(signWebhook("other", STAMP, '{"a":1}'), signature);
});

test("toEmail uses the brand name when there is one", () => {
  const plain = toEmail(event(), "a@b.com");
  assert.equal(plain.subject, "4 new problems on example.com");
  assert.ok(plain.lines.some((line) => line.includes("Critical: Old OpenSSL")));
  const branded = toEmail(event({ type: "test" }), "a@b.com", { name: "Northwind IT", color: "#123456", hideUs: true });
  assert.equal(branded.subject, "Test alert from Northwind IT");
  assert.ok(!branded.footnote?.includes("ScanLantern"));
});

test("checkHookUrl allows HTTPS hooks and refuses the rest", () => {
  assert.ok(checkHookUrl("slack", "https://hooks.slack.com/services/T0/B0/xyz").ok);
  assert.equal(checkHookUrl("slack", "https://evil.example.com/services/x").ok, false);
  assert.equal(checkHookUrl("slack", "https://hooks.slack.com.evil.com/services/x").ok, false);
  assert.ok(checkHookUrl("webhook", "https://example.com/hook").ok);
  assert.equal(checkHookUrl("webhook", "http://example.com/hook").ok, false);
  assert.equal(checkHookUrl("webhook", "https://user:pass@example.com/hook").ok, false);
  assert.equal(checkHookUrl("teams", "not a url").ok, false);
  assert.equal(checkHookUrl("webhook", "file:///etc/passwd").ok, false);
});

test("plans gate alert kinds", () => {
  assert.deepEqual(PLANS.free.alertKinds, ["email"]);
  assert.ok(PLANS.starter.alertKinds.includes("slack") && !PLANS.starter.alertKinds.includes("webhook"));
  assert.ok(PLANS.pro.alertKinds.includes("webhook"));
});
