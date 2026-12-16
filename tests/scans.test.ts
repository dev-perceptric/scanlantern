import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_STEPS, PICKABLE_STEPS, STEP_NAMES, describeChecks, stepsFor, storedChecks, wantsAttack } from "../src/lib/scans";
import { PLANS } from "../src/lib/plans";
import { zapPlan } from "../src/lib/zap";

test("no pick means the default scans, in run order, without the attack scan", () => {
  assert.deepEqual(stepsFor(null), DEFAULT_STEPS);
  assert.deepEqual(stepsFor([]), DEFAULT_STEPS);
  assert.ok(!DEFAULT_STEPS.includes("attack"));
  assert.ok(!DEFAULT_STEPS.includes("api"));
  assert.deepEqual(stepsFor(["nuclei", "email", "bogus"]), ["email", "nuclei"]);
});

test("picking the default scans is stored as null, so new scans join later", () => {
  assert.equal(storedChecks([...DEFAULT_STEPS]), null);
  assert.deepEqual(storedChecks(["ssl"]), ["ssl"]);
  assert.deepEqual(storedChecks([...STEP_NAMES]), STEP_NAMES);
});

test("the attack scan runs only when picked by name", () => {
  assert.equal(wantsAttack(null), false);
  assert.equal(wantsAttack(["attack"]), true);
  assert.equal(wantsAttack(["api"]), true);
  assert.equal(PLANS.free.attack, false);
  assert.equal(PLANS.starter.attack, true);
});

test("picks read as plain words", () => {
  assert.equal(describeChecks(null), "All scans");
  assert.equal(describeChecks([...PICKABLE_STEPS]), "All scans, plus Website attack scan (ZAP) and API scan (ZAP)");
  assert.equal(describeChecks([...DEFAULT_STEPS, "attack"]), "All scans, plus Website attack scan (ZAP)");
  assert.equal(describeChecks(["email", "headers"]), "Email security and Website settings");
  assert.equal(describeChecks(["email", "headers", "ssl"]), `3 of ${PICKABLE_STEPS.length} scans`);
});

test("the attack plan runs attack rules and turns passive rules off", () => {
  const plan = JSON.parse(zapPlan("https://example.com/", "/tmp/out", "UA", { mode: "attack" })) as { jobs: { type: string; parameters: Record<string, unknown> }[] }; // the plan is JSON we just built
  const types = plan.jobs.map((job) => job.type);
  assert.deepEqual(types, ["passiveScan-config", "spider", "activeScan", "report"]);
  assert.equal(plan.jobs[0].parameters.disableAllRules, true);
  const crawl = JSON.parse(zapPlan("https://example.com/", "/tmp/out", "UA")) as { jobs: { type: string }[] }; // same
  assert.ok(!crawl.jobs.some((job) => job.type === "activeScan"));
});
