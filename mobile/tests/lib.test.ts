import { test } from "node:test";
import assert from "node:assert/strict";
import { placeSignature } from "../src/lib/signature";
import { readCode } from "../src/lib/code";
import { guessKind } from "../src/lib/detect";
import { lockedAtStart, shouldLock } from "../src/lib/lock-rules";
import { findMrz } from "../src/lib/mrz";
import { move, overlaps, pageText, rotateBox, rotateSignature, shareableWords, textOf } from "../src/lib/page";
import { matches } from "../src/lib/search";
import { fileName, suggestTitle } from "../src/lib/title";
import { passwordProblem } from "../src/lib/password";
import type { Page, Scan, Word } from "../src/lib/types";

const word = (text: string, line: number, x = 0.1, y = 0.1): Word => ({ text, line, x, y, w: 0.1, h: 0.05 });
const lines = (...rows: string[]): readonly Word[] => rows.flatMap((row, line) => row.split(" ").map((text, index) => word(text, line, index * 0.12, line * 0.08)));
const page = (words: readonly Word[], more: Partial<Page> = {}): Page => ({ id: "p", source: "s", picture: "r", width: 1000, height: 1400, filter: "clean", marks: [], signature: null, words, ...more });
const scan = (more: Partial<Scan> = {}): Scan => ({ id: "s", kind: "document", title: "Lease", createdAt: 0, changedAt: 0, pages: [], codes: [], receipt: null, ...more });

// The specimen passport and card from ICAO document 9303.
const PASSPORT = ["P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", "L898902C36UTO7408122F1204159ZE184226B<<<<<10"];
const CARD = ["I<UTOD231458907<<<<<<<<<<<<<<<", "7408122F1204159UTO<<<<<<<<<<<6", "ERIKSSON<<ANNA<MARIA<<<<<<<<<<"];

test("finds the machine-readable lines of a passport and a card", () => {
  assert.equal(findMrz(["PASSPORT", ...PASSPORT])?.type, "passport");
  assert.equal(findMrz(CARD)?.type, "card");
});

test("text that only looks like those lines isn't an ID", () => {
  assert.equal(findMrz([PASSPORT[0], PASSPORT[1].replace("7408122", "7408123")]), null);
  assert.equal(findMrz(["Invoice 2210", "Total 44.10"]), null);
});

test("guesses what was scanned", () => {
  assert.equal(guessKind([page(lines(...PASSPORT))], []), "id");
  assert.equal(guessKind([page(lines("DRIVER LICENSE", "DOB 01/02/1990"), { width: 1586, height: 1000 })], []), "id");
  assert.equal(guessKind([page(lines("Open daily", "9 to 5"), { width: 1586, height: 1000 })], []), "document");
  assert.equal(guessKind([page(lines("Scan me"))], [{ value: "https://example.com", format: "qr" }]), "code");
  assert.equal(guessKind([page(lines("Your flight", "Gate B12 boards at 10:20 from terminal two", "Please bring this page and your passport along"))], [{ value: "M1", format: "aztec" }]), "document");
  assert.equal(guessKind([page(lines("Scan me")), page([])], [{ value: "x", format: "qr" }]), "document");
});

test("a link shows its real site and its tricks", () => {
  const plain = readCode({ value: "https://www.example.com/menu?a=1", format: "qr" });
  assert.deepEqual([plain.type, plain.type === "link" && plain.site, plain.type === "link" && plain.warnings], ["link", "www.example.com", []]);
  const warn = (value: string): string => {
    const code = readCode({ value, format: "qr" });
    return code.type === "link" ? `${code.site}|${code.warnings.join(" ")}` : code.type;
  };
  assert.match(warn("http://example.com"), /^example\.com\|.*isn't encrypted/);
  assert.match(warn("https://paypal.com@evil.example/login"), /^evil\.example\|.*before the @/);
  assert.match(warn("https://bit.ly/abc"), /short link/);
  assert.match(warn("https://192.168.0.1/x"), /numbers instead of a name/);
  assert.match(warn("https://аpple.com/"), /^xn--.*look like others/);
  assert.match(warn("HTTPS://EXAMPLE.COM/A"), /^example\.com\|$/);
  assert.equal(warn("javascript:alert(1)"), "text");
});

test("other codes say what they are", () => {
  assert.deepEqual(readCode({ value: "WIFI:T:WPA;S:Cafe\\;Bar;P:pa\\:ss;;", format: "qr" }), { type: "wifi", network: "Cafe;Bar", password: "pa:ss" });
  assert.equal(readCode({ value: "4006381333931", format: "ean13" }).type, "product");
  assert.equal(readCode({ value: "mailto:a@example.com?subject=Hi", format: "qr" }).type, "email");
  assert.equal(readCode({ value: "tel:+15550100", format: "qr" }).type, "phone");
  assert.equal(readCode({ value: "Table 7", format: "qr" }).type, "text");
});

test("blacked-out words never reach the PDF, the copied text or search", () => {
  const words = [word("Number", 0, 0.1), word("X1234567", 0, 0.5), word("Name", 1, 0.1, 0.5)];
  const marked = page(words, { marks: [{ x: 0.55, y: 0.12, w: 0.02, h: 0.01 }] });
  assert.deepEqual(shareableWords(marked).map(({ text }) => text), ["Number", "Name"]);
  assert.equal(pageText(marked), "Number\nName");
  assert.equal(matches(scan({ pages: [marked] }), "x1234567"), false);
  assert.equal(textOf(scan({ pages: [marked, page(lines("Second"))] })), "Number\nName\n\nSecond");
});

test("boxes that only touch don't overlap", () => {
  assert.equal(overlaps({ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }), false);
});

test("turning a page four times brings everything back", () => {
  const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9);
  const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 };
  const once = rotateBox(box);
  near(once.x, 0.7); near(once.y, 0.1); near(once.w, 0.1); near(once.h, 0.3);
  const back = rotateBox(rotateBox(rotateBox(once)));
  near(back.x, box.x); near(back.y, box.y);
  const signed = rotateSignature({ box, strokes: [[{ x: 0, y: 0 }]] });
  near(signed.strokes[0][0].x, 1); near(signed.strokes[0][0].y, 0);
});

test("search looks at names and text, ignoring case, accents and word order", () => {
  const item = scan({ title: "Café lease", pages: [page(lines("Monthly rent due"))] });
  assert.ok(matches(item, "RENT cafe"));
  assert.ok(matches(item, "  "));
  assert.ok(!matches(item, "rent invoice"));
  assert.ok(matches(scan({ codes: [{ value: "https://example.com", format: "qr" }] }), "example"));
});

test("names a scan after its first real line", () => {
  const at = new Date(2027, 0, 5);
  assert.equal(suggestTitle("document", ["12", "LEASE AGREEMENT", "between"], at), "Lease agreement");
  assert.match(suggestTitle("document", ["--"], at), /^Document .*5/);
  assert.match(suggestTitle("id", ["SMITH", "X123"], at), /^ID /);
  assert.ok(suggestTitle("document", ["word ".repeat(40)], at).length <= 60);
});

test("file names are safe to save anywhere", () => {
  assert.equal(fileName("Tax 2026/27: final?"), "Tax 2026 27 final");
  assert.equal(fileName("../.."), "Scan");
  assert.equal(fileName("Łódź 家"), "Łódź 家");
});

test("a PDF password must be one that every reader accepts", () => {
  assert.equal(passwordProblem("lantern-77"), null);
  assert.ok(passwordProblem("short"));
  assert.ok(passwordProblem("pässword12"));
  assert.ok(passwordProblem("x".repeat(33)));
});

test("moving pages stays inside the list", () => {
  assert.deepEqual(move(["a", "b", "c"], 2, -1), ["a", "c", "b"]);
  assert.deepEqual(move(["a", "b"], 0, -1), ["a", "b"]);
});

test("locks after a minute away", () => {
  assert.equal(shouldLock(true, 0, 60_000), true);
  assert.equal(shouldLock(true, 1, 60_000), false);
  assert.equal(shouldLock(false, 0, 90_000), false);
});

test("a signature is trimmed to its ink, keeps its shape, and stays on the page", () => {
  const ink = [[{ x: 0.25, y: 0.4 }, { x: 0.75, y: 0.6 }]];
  const placed = placeSignature(ink, { x: 0.99, y: 0.99 }, 2, { width: 1000, height: 1400 });
  assert.ok(placed);
  const { box, strokes } = placed;
  assert.ok(box.x + box.w <= 1 && box.y + box.h <= 1);
  assert.deepEqual(strokes, [[{ x: 0, y: 0 }, { x: 1, y: 1 }]]);
  // On the pad the ink is 0.5 wide and 0.2 high, and the pad is twice as wide as high: 5 to 1.
  assert.ok(Math.abs((box.w * 1000) / (box.h * 1400) - 5) < 1e-6);
  assert.equal(placeSignature([], { x: 0.5, y: 0.5 }, 2, { width: 1, height: 1 }), null);
  const line = placeSignature([[{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }]], { x: 0.5, y: 0.5 }, 2, { width: 1000, height: 1400 });
  assert.ok(line && line.strokes.flat().every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)) && line.box.h > 0);
});

test("the app opens when iOS won't read the lock setting, and stays locked to be safe", () => {
  assert.equal(lockedAtStart(() => "on"), true);
  assert.equal(lockedAtStart(() => null), false);
  assert.equal(
    lockedAtStart(() => {
      throw new Error("A required entitlement isn't present.");
    }),
    true,
  );
});
