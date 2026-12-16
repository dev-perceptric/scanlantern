import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMetadata, cleanName, cleanSourceUrl, isFileVerdict } from "../src/lib/file-scans";
import { fileSize } from "../src/lib/file-labels";
import { PLANS } from "../src/lib/plans";
import { parseBazaarCsv } from "../worker/files";

test("file names lose folders and control characters", () => {
  assert.equal(cleanName("C:\\Users\\me\\invoice.pdf"), "invoice.pdf");
  assert.equal(cleanName("../../etc/passwd"), "passwd");
  assert.equal(cleanName("bad\u0000na\nme.txt"), "badname.txt");
  assert.equal(cleanName("x".repeat(400)).length, 255);
});

test("metadata must be a small object of strings", () => {
  assert.deepEqual(cleanMetadata(undefined), { ok: true, value: {} });
  assert.deepEqual(cleanMetadata('{"user":"42"}'), { ok: true, value: { user: "42" } });
  assert.equal(cleanMetadata("[1]").ok, false);
  assert.equal(cleanMetadata('{"n":1}').ok, false);
  assert.equal(cleanMetadata(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, "v"]))).ok, false);
});

test("fetch URLs must be http or https with no password", () => {
  assert.equal(cleanSourceUrl("https://example.com/a.zip").ok, true);
  assert.equal(cleanSourceUrl("ftp://example.com/a.zip").ok, false);
  assert.equal(cleanSourceUrl("https://user:pw@example.com/a").ok, false);
  assert.equal(cleanSourceUrl("not a url").ok, false);
});

test("MalwareBazaar CSV gives hashes and family names", () => {
  const csv = [
    "# MalwareBazaar recent additions",
    '"2026-12-16 09:00:00", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "d41d8cd98f00b204e9800998ecf8427e", "da39a3ee5e6b4b0d3255bfef95601890afd80709", "someone", "a.exe", "exe", "application/x-dosexec", "AgentTesla", "n/a", "n/a", "n/a", "n/a", "n/a"',
    '"2026-12-16 09:01:00", "0000000000000000000000000000000000000000000000000000000000000001", "x", "y", "someone", "b.exe", "exe", "application/x-dosexec", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a"',
    '"bad line", "not-a-hash"',
  ].join("\n");
  assert.deepEqual(parseBazaarCsv(csv), [
    { sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", name: "AgentTesla" },
    { sha256: "0000000000000000000000000000000000000000000000000000000000000001", name: "Known malware" },
  ]);
});

test("verdicts, sizes and plan limits", () => {
  assert.equal(isFileVerdict("malicious"), true);
  assert.equal(isFileVerdict("bad"), false);
  assert.equal(fileSize(68), "68 bytes");
  assert.equal(fileSize(1_572_864), "1.5 MB");
  assert.ok(PLANS.free.fileScans < PLANS.starter.fileScans && PLANS.starter.fileScans < PLANS.pro.fileScans && PLANS.pro.fileScans < PLANS.msp.fileScans);
  assert.ok(PLANS.free.fileMb <= PLANS.starter.fileMb);
});
