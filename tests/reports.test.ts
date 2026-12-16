import { test } from "node:test";
import assert from "node:assert/strict";
import { fromWithName, renderMessage } from "../src/lib/email";
import type { FindingRow } from "../src/lib/queries";
import { logoType, parseColor, parseRecipients, pdfFileName, topRisks } from "../src/lib/reports";

test("parseColor keeps hex colors and drops the rest", () => {
  assert.equal(parseColor("#1F6FEB"), "#1f6feb");
  assert.equal(parseColor(" #abc "), "#aabbcc");
  assert.equal(parseColor("red"), null);
  assert.equal(parseColor("#12345g"), null);
  assert.equal(parseColor("#1234"), null);
  assert.equal(parseColor("#fff;background:url(x)"), null);
});

test("logoType reads PNG, JPEG and WebP signatures and refuses SVG", () => {
  assert.equal(logoType(Buffer.from("89504e470d0a1a0a0000", "hex")), "image/png");
  assert.equal(logoType(Buffer.from("ffd8ffe000", "hex")), "image/jpeg");
  assert.equal(logoType(Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ", "latin1")), "image/webp");
  assert.equal(logoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(logoType(Buffer.from("GIF89a")), null);
});

test("parseRecipients splits, dedupes and flags bad addresses", () => {
  const { emails, bad } = parseRecipients("Owner@Client.com, it@client.com;\nowner@client.com  bob@ x@y <a@b.com>");
  assert.deepEqual(emails, ["owner@client.com", "it@client.com"]);
  assert.deepEqual(bad, ["bob@", "x@y", "<a@b.com>"]);
});

const HIGH_ODDS = 0.9;
const HIGHER_ODDS = 0.95;
const LOW_ODDS = 0.1;

const finding = (id: string, severity: FindingRow["severity"], kev: boolean, epss: number | null): FindingRow =>
  ({ id, severity, kev, epss }) as FindingRow; // only the fields topRisks reads

test("topRisks puts known exploited first, then severity, then exploit odds", () => {
  const order = topRisks([finding("a", "high", false, HIGH_ODDS), finding("b", "critical", false, null), finding("c", "medium", true, LOW_ODDS), finding("d", "high", false, HIGHER_ODDS)]).map((item) => item.id);
  assert.deepEqual(order, ["c", "b", "d", "a"]);
});

test("pdfFileName is plain ASCII", () => {
  assert.equal(pdfFileName("Executive summary for example.com, Dec 16, 2026"), "Executive-summary-for-example-com-Dec-16-2026.pdf");
  assert.equal(pdfFileName('"; rm -rf / ü'), "rm-rf.pdf");
  assert.equal(pdfFileName("…"), "report.pdf");
});

test("fromWithName swaps the display name and strips header tricks", () => {
  assert.equal(fromWithName("Northwind IT", "ScanLantern <alerts@mail.scanlantern.com>"), "Northwind IT <alerts@mail.scanlantern.com>");
  assert.equal(fromWithName('Evil" <x@evil.com>\r\nBcc: y', "alerts@mail.scanlantern.com"), "Evil xevil.comBcc y <alerts@mail.scanlantern.com>");
  assert.equal(fromWithName("<>", "ScanLantern <a@b.com>"), "ScanLantern <a@b.com>");
});

test("branded emails use the brand and can hide ScanLantern", () => {
  const html = renderMessage({ to: "a@b.com", subject: "s", heading: "h", lines: ["x"], brand: { name: "Northwind <IT>", color: "#1f6feb", hideUs: true } });
  assert.ok(html.includes("Northwind &lt;IT&gt;"));
  assert.ok(html.includes("#1f6feb"));
  assert.ok(!html.includes("ScanLantern finds"));
  assert.ok(renderMessage({ to: "a@b.com", subject: "s", heading: "h", lines: [] }).includes("ScanLantern finds"));
});
