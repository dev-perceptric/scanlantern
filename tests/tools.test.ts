import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeHost } from "../src/lib/net";
import { sql } from "../src/lib/db";
import { isDkimRecord, policyMode } from "../src/lib/tools/probe-email";
import { emailDraft, headersDraft, runTool, sslDraft, type ToolResult } from "../src/lib/tools/run";
import { hostAllowed, isSlug, loadResult, newSlug, recentSlug, saveResult, visitorLimit } from "../src/lib/tools/store";
import { purgeToolResults } from "../src/lib/tools/purge";
import { TOOL_IDS, TOOLS, isToolId } from "../src/lib/tools/catalog";
import type { SafeResponse } from "../src/lib/checks/http";
import type { TlsReport } from "../src/lib/checks/tls";

const NO_TLS: TlsReport = { ok: false, protocol: undefined, issuer: undefined, validTo: undefined, daysLeft: undefined, trusted: false, trustError: undefined, findings: [] };
const DAYS_LEFT = 60;
const GOOD_TLS: TlsReport = { ...NO_TLS, ok: true, protocol: "TLSv1.3", issuer: "Let's Encrypt / R11", validTo: "Feb 1 00:00:00 2027 GMT", daysLeft: DAYS_LEFT, trusted: true };

const response = (headers: Readonly<Record<string, string>>): SafeResponse => ({
  url: "https://example.com/", status: 200, headers, body: "", bytes: Buffer.alloc(0), truncated: false, redirects: [],
});

test("every tool has a page, text and questions", () => {
  TOOL_IDS.forEach((id) => {
    assert.equal(TOOLS[id].id, id);
    assert.ok(TOOLS[id].checks.length > 0 && TOOLS[id].faq.length > 0);
  });
  assert.equal(isToolId("ssl-checker"), true);
  assert.equal(isToolId("port-scan"), false);
});

test("unicode domains become punycode", () => {
  assert.equal(normalizeHost("https://bücher.de/shop"), "xn--bcher-kva.de");
});

test("DKIM records and MTA-STS policy files are read", () => {
  assert.equal(isDkimRecord("v=DKIM1; k=rsa; p=MIIBIjANBg"), true);
  assert.equal(isDkimRecord("k=rsa; p=MIIBIjANBg"), true);
  assert.equal(isDkimRecord("v=spf1 -all"), false);
  assert.equal(isDkimRecord("k=rsa; p="), false);
  assert.equal(policyMode("version: STSv1\nmode: enforce\nmx: mail.example.com\nmax_age: 86400"), "enforce");
  assert.equal(policyMode("version: STSv1"), undefined);
});

test("SSL draft: no connection gives a plain note and no grade rows", () => {
  const draft = sslDraft(NO_TLS, undefined);
  assert.equal(draft.rows.length, 0);
  assert.match(draft.note ?? "", /port 443/);
});

test("SSL draft flags old TLS, weak ciphers and a name mismatch", () => {
  const probe = { versions: ["TLSv1", "TLSv1.2", "TLSv1.3"] as const, weakCipher: "DES-CBC3-SHA", chain: [], names: ["other.com"], nameMatch: false };
  const draft = sslDraft(GOOD_TLS, probe);
  const titles = draft.issues.map((item) => item.title).join("\n");
  assert.match(titles, /TLS 1\.0/);
  assert.match(titles, /3DES/);
  assert.match(titles, /doesn't match/);
  assert.equal(draft.rows.find((row) => row.label === "TLS 1.1")?.value, "Off");
  assert.equal(draft.issues.every((item) => item.steps.every((step) => !step.includes("Rescan"))), true);
});

test("SSL draft: a clean server has no issues", () => {
  const probe = { versions: ["TLSv1.2", "TLSv1.3"] as const, weakCipher: undefined, chain: [{ subject: "example.com", issuer: "R11", validTo: "" }], names: ["example.com"], nameMatch: true };
  assert.equal(sslDraft(GOOD_TLS, probe).issues.length, 0);
});

test("email draft flags missing DKIM and unenforced MTA-STS only when the domain takes mail", () => {
  const report = { hasMx: true, spf: ["v=spf1 include:_spf.google.com -all"], dmarc: "v=DMARC1; p=reject", findings: [] };
  const withMail = emailDraft("example.com", report, { mx: [{ host: "mx.example.com", priority: 10 }], dkim: [], mtaSts: { record: undefined, mode: undefined }, tlsRpt: undefined });
  assert.deepEqual(withMail.issues.map((item) => item.severity), ["low", "info"]);
  assert.equal(withMail.rows.find((row) => row.label === "DMARC policy")?.mark, "pass");
  const noMail = emailDraft("example.com", { ...report, hasMx: false }, { mx: [], dkim: [], mtaSts: { record: undefined, mode: undefined }, tlsRpt: undefined });
  assert.equal(noMail.issues.length, 0);
  assert.match(noMail.note ?? "", /no mail servers/);
});

test("headers draft lists missing headers and counts CSP frame-ancestors", () => {
  const draft = headersDraft("example.com", [], true, response({ "content-security-policy": "frame-ancestors 'none'", server: "nginx" }));
  assert.equal(draft.rows.find((row) => row.label === "X-Frame-Options")?.mark, "pass");
  assert.equal(draft.rows.find((row) => row.label === "Referrer-Policy")?.value, "Missing");
  assert.equal(draft.issues.length, 2);
  assert.match(headersDraft("example.com", [], false, undefined).note ?? "", /could not connect/);
});

test("runTool refuses names that point to private addresses", async () => {
  await assert.rejects(runTool("ssl-checker", "localhost.localdomain"));
});

test("results save, load by tool and slug, and count as recent", async () => {
  const host = `t${Date.now()}.example.com`;
  const result: ToolResult = { tool: "security-headers", host, grade: "B", note: null, rows: [{ label: "HTTPS works", value: "Yes", mark: "pass" }], issues: [], checkedAt: new Date().toISOString() };
  const slug = await saveResult(result);
  assert.equal(isSlug(slug), true);
  assert.equal((await loadResult("security-headers", slug))?.host, host);
  assert.equal(await loadResult("ssl-checker", slug), undefined);
  assert.equal(await loadResult("security-headers", "../../etc"), undefined);
  assert.equal(await recentSlug("security-headers", host), slug);
  await sql`update tool_results set created_at = now() - interval '31 days' where id = ${slug}`;
  assert.equal(await recentSlug("security-headers", host), undefined);
  assert.ok((await purgeToolResults()) >= 1);
  assert.equal(await loadResult("security-headers", slug), undefined);
  assert.equal(isSlug(newSlug()), true);
});

test("limits: 10 a minute per visitor, 30 an hour per host", async () => {
  const ip = `test-${Date.now()}`;
  const host = `limit-${Date.now()}.example.com`;
  const visitor = await Promise.all(Array.from({ length: 11 }, () => visitorLimit(ip)));
  assert.equal(visitor.filter(Boolean).length, 1);
  const hosts = await Promise.all(Array.from({ length: 31 }, () => hostAllowed(host)));
  assert.equal(hosts.filter((ok) => !ok).length, 1);
  await sql`delete from rate_limits where key like ${`tool:%${ip}`} or key = ${`tool:host:${host}`}`;
});
