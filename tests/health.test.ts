import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SCORE, healthBand, healthScore } from "../src/lib/health";

const MIXED = ["high", "medium", "medium", "medium", "low", "low", "low", "low"] as const;
/** 100 minus 10 for the high, 3 times 4 for the mediums, and 4 times 1 for the lows. */
const MIXED_SCORE = 74;

test("the score starts full and drops for each open problem", () => {
  assert.equal(healthScore([]), MAX_SCORE);
  assert.equal(healthScore(["info", "info"]), MAX_SCORE);
  assert.equal(healthScore(MIXED), MIXED_SCORE);
  assert.equal(healthScore(["critical", "critical", "critical", "critical", "critical"]), 0);
});

test("bands go from good to at risk", () => {
  assert.equal(healthBand(MAX_SCORE).label, "Good health");
  assert.equal(healthBand(MIXED_SCORE).label, "Fair health");
  assert.equal(healthBand(healthScore(["critical", "critical"])).label, "Poor health");
  assert.equal(healthBand(0).label, "At risk");
});
