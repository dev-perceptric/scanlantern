import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkPeriod, packFileName, parseDay, periodBounds, presetPeriod } from "../src/lib/evidence";
import { PLANS } from "../src/lib/plans";
import { ZipTooBig, ZipWriter } from "../worker/zip";

const TODAY = new Date("2026-12-18T15:00:00Z");
const BIG = 10_000_000;
const TINY = 200;
const REPEAT = 5000;
const QUARTER = 3;
const YEAR = 12;
const NOISE_LENGTH = 2000;
const PRIME = 7919;
const BYTE = 256;

test("real dates parse and fake ones don't", () => {
  assert.equal(parseDay("2026-02-28")?.toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(parseDay("2026-02-30"), null);
  assert.equal(parseDay("2026-2-3"), null);
  assert.equal(parseDay(""), null);
});

test("presets end today and cover whole months", () => {
  assert.deepEqual(presetPeriod(QUARTER, TODAY), { start: "2026-09-19", end: "2026-12-18" });
  assert.deepEqual(presetPeriod(YEAR, TODAY), { start: "2025-12-19", end: "2026-12-18" });
});

test("typed periods are checked", () => {
  assert.deepEqual(checkPeriod("2026-01-01", "2026-12-18", TODAY), { ok: true, period: { start: "2026-01-01", end: "2026-12-18" } });
  assert.equal(checkPeriod("2026-01-01", "2026-12-19", TODAY).ok, false);
  assert.equal(checkPeriod("2026-06-01", "2026-05-01", TODAY).ok, false);
  assert.equal(checkPeriod("2025-01-01", "2026-12-01", TODAY).ok, false);
  assert.equal(checkPeriod("nope", "2026-12-01", TODAY).ok, false);
  assert.equal(checkPeriod("2026-12-18", "2026-12-18", TODAY).ok, true);
});

test("a period covers its whole last day", () => {
  const { from, until } = periodBounds({ start: "2026-01-01", end: "2026-01-31" });
  assert.equal(from.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(until.toISOString(), "2026-02-01T00:00:00.000Z");
});

test("file names are safe", () => {
  const period = { start: "2026-01-01", end: "2026-12-31" };
  assert.equal(packFileName("Acme Dental & Co.", period), "acme-dental-co-evidence-2026-01-01-to-2026-12-31.zip");
  assert.equal(packFileName("../../etc", period), "etc-evidence-2026-01-01-to-2026-12-31.zip");
  assert.equal(packFileName("日本", period), "workspace-evidence-2026-01-01-to-2026-12-31.zip");
});

test("only paid plans get evidence packs", () => {
  assert.equal(PLANS.free.evidence, false);
  assert.equal(PLANS.starter.evidence, true);
});

test("the ZIP opens and holds the same bytes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    const csv = join(dir, "scans.csv");
    const md = join(dir, "controls.md");
    writeFileSync(csv, "\uFEFFid,host\r\n".concat("1,example.com\r\n".repeat(REPEAT)));
    writeFileSync(md, "# Café ✓\n");
    const out = join(dir, "pack.zip");
    const zip = await ZipWriter.create(out, BIG);
    await zip.addFile("scans.csv", csv);
    await zip.addFile("controls.md", md);
    const size = await zip.finish();
    assert.equal(size, readFileSync(out).length);
    execFileSync("unzip", ["-tq", out]);
    const back = join(dir, "back");
    execFileSync("unzip", ["-q", out, "-d", back]);
    assert.deepEqual(readFileSync(join(back, "scans.csv")), readFileSync(csv));
    assert.deepEqual(readFileSync(join(back, "controls.md")), readFileSync(md));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the ZIP stops at its size cap", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    const noise = join(dir, "noise.bin");
    writeFileSync(noise, Buffer.from(Array.from({ length: NOISE_LENGTH }, (_, index) => (index * PRIME) % BYTE)));
    const zip = await ZipWriter.create(join(dir, "pack.zip"), TINY);
    await assert.rejects(zip.addFile("noise.bin", noise), ZipTooBig);
    await zip.abandon();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
