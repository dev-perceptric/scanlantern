import { test } from "node:test";
import assert from "node:assert/strict";
import { STEP_NAMES, describeChecks, stepsFor, storedChecks } from "../src/lib/scans";

test("no pick means every scan, in run order", () => {
  assert.deepEqual(stepsFor(null), STEP_NAMES);
  assert.deepEqual(stepsFor([]), STEP_NAMES);
  assert.deepEqual(stepsFor(["nuclei", "email", "bogus"]), ["email", "nuclei"]);
});

test("picking every scan is stored as null, so new scans join later", () => {
  assert.equal(storedChecks([...STEP_NAMES]), null);
  assert.deepEqual(storedChecks(["ssl"]), ["ssl"]);
});

test("picks read as plain words", () => {
  assert.equal(describeChecks(null), "All scans");
  assert.equal(describeChecks(["email", "headers"]), "Email security and Website settings");
  assert.equal(describeChecks(["email", "headers", "ssl"]), `3 of ${STEP_NAMES.length} scans`);
});
