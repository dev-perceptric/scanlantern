import { test } from "node:test";
import assert from "node:assert/strict";
import { plainText, zapFindings, zapPlan, type ZapReport } from "../src/lib/zap";

const REPORT: ZapReport = {
  site: [
    {
      "@name": "https://example.com",
      alerts: [
        {
          pluginid: "10010",
          alertRef: "10010",
          alert: "Cookie No HttpOnly Flag",
          riskcode: "1",
          confidence: "2",
          desc: "<p>A cookie has been set without the HttpOnly flag.</p>",
          solution: "<p>Ensure that the HttpOnly flag is set for all cookies.</p>",
          reference: "<p>https://owasp.org/www-community/HttpOnly</p>",
          count: "2",
          instances: [{ uri: "https://example.com/", param: "sid", evidence: "Set-Cookie: sid" }, { uri: "https://example.com/login", param: "sid" }],
        },
        { pluginid: "10038", alertRef: "10038-1", alert: "Content Security Policy (CSP) Header Not Set", riskcode: "2", confidence: "3", count: "4" },
        { pluginid: "10109", alertRef: "10109", alert: "Modern Web Application", riskcode: "0", confidence: "2", count: "1" },
        {
          pluginid: "40025",
          alertRef: "40025",
          alert: "Proxy Disclosure",
          riskcode: "2",
          confidence: "2",
          desc: "<p>1 proxy server(s) were detected &amp; fingerprinted.</p>",
          solution: "<p>Disable the TRACE method.</p><p>Configure the proxy to hide its details.</p>",
          count: "1",
          instances: [{ uri: "https://example.com/" }, { uri: "https://example.com/" }],
        },
        { pluginid: "10202", alertRef: "10202", alert: "Absence of Anti-CSRF Tokens", riskcode: "2", confidence: "0", count: "1" },
      ],
    },
    {
      "@name": "http://example.com",
      alerts: [{ pluginid: "10010", alertRef: "10010", alert: "Cookie No HttpOnly Flag", riskcode: "1", confidence: "2", count: "1", instances: [{ uri: "http://example.com/" }] }],
    },
  ],
};

test("ZAP alerts become plain findings, without repeats, notes or false positives", () => {
  const findings = zapFindings(REPORT);
  assert.deepEqual(findings.map((item) => item.fingerprint), ["zap:10010", "zap:40025"]);
  const [cookie, proxy] = findings;
  assert.equal(cookie.scanner, "zap");
  assert.equal(cookie.severity, "low");
  assert.ok(cookie.title.includes("HttpOnly"));
  assert.ok(cookie.evidence.startsWith("Seen in 3 places."));
  assert.ok(cookie.evidence.includes("https://example.com/ (sid): Set-Cookie: sid"));
  assert.deepEqual(cookie.refs, ["https://owasp.org/www-community/HttpOnly"]);
  assert.equal(proxy.severity, "medium");
  assert.equal(proxy.title, "Proxy Disclosure");
  assert.equal(proxy.summary, "1 proxy server(s) were detected & fingerprinted.");
  assert.equal(proxy.evidence, "Seen in 1 place.\nhttps://example.com/");
  assert.deepEqual(proxy.fix.steps, ["Disable the TRACE method.", "Configure the proxy to hide its details."]);
  assert.deepEqual(zapFindings({}), []);
});

test("HTML from ZAP reads as plain text", () => {
  assert.equal(plainText("<p>a &lt;b&gt;</p>\n<p>c</p>"), "a <b> c");
});

test("the crawl stays on the target's own site", () => {
  const plan = JSON.parse(zapPlan("https://shop.example.com/", "/tmp/out", "UA")) as { env: { contexts: { includePaths: string[] }[] } }; // the plan is JSON we just built
  const [scope] = plan.env.contexts[0].includePaths;
  // The scope ZAP gets for shop.example.com. Matches: "https://shop.example.com/cart". Rejects: "https://shop.example.com.evil.net/".
  // https://regex101.com/r/T3kq8L/1
  const inScope = new RegExp(scope);
  assert.ok(inScope.test("https://shop.example.com/cart"));
  assert.ok(inScope.test("http://shop.example.com:8080/"));
  assert.ok(!inScope.test("https://shop.example.com.evil.net/"));
  assert.ok(!inScope.test("https://shopxexample.com/"));
});

test("attack findings get their own scanner and plain text", () => {
  const report: ZapReport = { site: [{ alerts: [{ pluginid: "40018", alertRef: "40018", alert: "SQL Injection", riskcode: "3", confidence: "2", count: "1", instances: [{ uri: "https://example.com/?id=1", param: "id" }] }] }] };
  const [sqli] = zapFindings(report, "attack");
  assert.equal(sqli.fingerprint, "attack:40018");
  assert.equal(sqli.scanner, "attack");
  assert.equal(sqli.severity, "high");
  assert.ok(sqli.title.includes("SQL injection"));
});
