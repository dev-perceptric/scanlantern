import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, csvFile } from "../src/lib/csv";
import { MAX_TAGS, cvesIn, parseTags, ruleFor, ruleMatches, ruledState, type RiskRule } from "../src/lib/risk";

const DAY_MS = 86_400_000;
const EXTRA_TAGS = 5;
const SAMPLE_CVSS = 9.8;
const now = new Date("2026-12-16T12:00:00Z");

const rule = (overrides: Partial<RiskRule>): RiskRule => ({
  id: "r1",
  matchTitle: null,
  matchSeverity: null,
  scope: "all",
  scopeTargetId: null,
  scopeTag: null,
  action: "accept",
  newSeverity: null,
  reason: "Office only",
  expiresAt: null,
  createdAt: new Date(now.getTime() - DAY_MS),
  ...overrides,
});

const subject = { title: "SSH open", scannerSeverity: "medium", targetId: "t1", tags: ["Prod"] } as const;

test("parseTags trims, drops odd characters and dedupes without case", () => {
  assert.deepEqual(parseTags(" prod, Prod ,client: acme,<b>x</b>,, pci "), ["prod", "client: acme", "bx/b", "pci"]);
  const many = Array.from({ length: MAX_TAGS + EXTRA_TAGS }, (_, index) => `t${index}`).join(",");
  assert.equal(parseTags(many).length, MAX_TAGS);
});

test("cvesIn finds CVE ids in any text, once each", () => {
  assert.deepEqual(cvesIn("Fixes CVE-2021-44228 and cve-2021-44228.", "see https://nvd.nist.gov/vuln/detail/CVE-2023-4863"), ["CVE-2021-44228", "CVE-2023-4863"]);
  assert.deepEqual(cvesIn("CVE-21-1", "CVE-2021-12", "no ids here"), []);
});

test("rules match on title, severity, target and tag", () => {
  assert.ok(ruleMatches(rule({ matchTitle: "SSH open" }), subject, now));
  assert.ok(!ruleMatches(rule({ matchTitle: "Other" }), subject, now));
  assert.ok(ruleMatches(rule({ matchSeverity: "medium" }), subject, now));
  assert.ok(!ruleMatches(rule({ matchSeverity: "high" }), subject, now));
  assert.ok(ruleMatches(rule({ scope: "target", scopeTargetId: "t1" }), subject, now));
  assert.ok(!ruleMatches(rule({ scope: "target", scopeTargetId: "t2" }), subject, now));
  assert.ok(ruleMatches(rule({ scope: "tag", scopeTag: "prod" }), subject, now));
  assert.ok(!ruleMatches(rule({ scope: "tag", scopeTag: "dev" }), subject, now));
  assert.ok(!ruleMatches(rule({ expiresAt: new Date(now.getTime() - 1) }), subject, now));
});

test("the oldest matching rule wins", () => {
  const older = rule({ id: "old", createdAt: new Date(now.getTime() - DAY_MS - DAY_MS) });
  const newer = rule({ id: "new" });
  assert.equal(ruleFor([newer, older], subject, now)?.id, "old");
});

test("ruledState accepts, re-rates and releases", () => {
  const open = { status: "open", severity: "medium", ruleId: null, scannerSeverity: "medium" } as const;
  assert.deepEqual(ruledState(open, rule({})), { status: "accepted", severity: "medium", ruleId: "r1" });
  const lower = rule({ id: "r2", action: "severity", newSeverity: "low" });
  assert.deepEqual(ruledState(open, lower), { status: "open", severity: "low", ruleId: "r2" });
  const held = { status: "accepted", severity: "medium", ruleId: "r1", scannerSeverity: "medium" } as const;
  assert.deepEqual(ruledState(held, undefined, rule({})), { status: "open", severity: "medium", ruleId: null });
  const personAccepted = { status: "accepted", severity: "low", ruleId: "r2", scannerSeverity: "medium" } as const;
  assert.deepEqual(ruledState(personAccepted, undefined, lower), { status: "accepted", severity: "medium", ruleId: null });
  assert.deepEqual(ruledState(personAccepted, lower, lower), { status: "accepted", severity: "low", ruleId: "r2" });
});

test("CSV cells are quoted and formulas are defused", () => {
  assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("@sum"), "'@sum");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(SAMPLE_CVSS), String(SAMPLE_CVSS));
  assert.equal(csvFile([["a", "b"], ["1", "line\nbreak"]]), 'a,b\r\n1,"line\nbreak"\r\n');
});
