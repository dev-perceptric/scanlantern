import { test } from "node:test";
import assert from "node:assert/strict";
import { foldOf, halves } from "../src/lib/book";
import { doorFrom } from "../src/lib/doors";
import { isHidden } from "../src/lib/folder-rules";
import { searchItems } from "../src/lib/search-items";
import { WHOLE } from "../src/lib/shape";
import type { Page, Scan, Word } from "../src/lib/types";

const word = (text: string, x: number, y: number, w = 0.05): Word => ({ text, line: 0, x, y, w, h: 0.02 });
const page = (over: Partial<Page>): Page => ({ id: "p", source: "s.jpg", original: null, corners: null, picture: "p.jpg", width: 1000, height: 700, filter: "clean", marks: [], items: [], words: [], wordsAt: 0, codes: [], changedAt: 1, was: [], ...over });
const scan = (over: Partial<Scan>): Scan => ({ id: "a", kind: "document", title: "Lease", named: false, createdAt: 1, changedAt: 1, stamps: {}, deletedAt: null, pages: [page({ words: [word("rent", 0.1, 0.1)] })], deletedPages: [], gonePages: [], codes: [], receipt: null, contact: null, expiry: null, folder: null, favorite: false, ...over });

test("the fold of a book is the gap between its two columns of text", () => {
  const rows = Array.from({ length: 12 }, (_, row) => [word("left", 0.08, row * 0.07, 0.36), word("right", 0.52, row * 0.07, 0.4)]).flat();
  assert.ok(Math.abs(foldOf(rows) - 0.48) < 0.01);
  assert.equal(foldOf([]), 0.5);
  assert.equal(foldOf([word("one wide heading", 0.1, 0.1, 0.8)]), 0.5);
});

test("a spread is cut in two along its fold, also when the photo was taken at an angle", () => {
  const [left, right] = halves(WHOLE, 0.4);
  assert.deepEqual([left[1].x, left[2].x, right[0].x, right[3].x].map((x) => Math.round(x * 100)), [40, 40, 40, 40]);
  const tilted = [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.1 }, { x: 0.95, y: 0.9 }, { x: 0.05, y: 0.8 }] as const;
  const [one, two] = halves(tilted, 0.5);
  assert.deepEqual([one[0], one[3], two[1], two[2]], [tilted[0], tilted[3], tilted[1], tilted[2]]);
  assert.deepEqual([one[1], one[2]], [two[0], two[3]]);
  const edge = (one[1].x - 0.1) / 0.8;
  assert.ok(Math.abs(one[1].y - (0.2 - 0.1 * edge)) < 1e-9, "the cut starts on the page's own top edge");
});

test("the ways into the app are told apart, and anything unknown is ignored", () => {
  assert.deepEqual(doorFrom("camera"), { type: "add", from: "camera" });
  assert.deepEqual(doorFrom("codes"), { type: "codes" });
  assert.deepEqual(doorFrom("scan:abc-1"), { type: "scan", id: "abc-1" });
  assert.deepEqual(doorFrom("file:///private/Inbox/My%20file.pdf"), { type: "file", uri: "file:///private/Inbox/My%20file.pdf" });
  assert.equal(doorFrom("scan:../settings"), null);
  assert.equal(doorFrom("https://example.com"), null);
});

test("scans in a locked folder stay hidden until it's opened", () => {
  assert.equal(isHidden({ folder: "Taxes" }, ["Taxes"], []), true);
  assert.equal(isHidden({ folder: "Taxes" }, ["Taxes"], ["Taxes"]), false);
  assert.equal(isHidden({ folder: "Trip" }, ["Taxes"], []), false);
  assert.equal(isHidden({ folder: null }, null, []), false);
  assert.equal(isHidden({ folder: "Trip" }, null, []), true, "when the list can't be read, every folder counts as locked");
});

test("iPhone search never learns about IDs, codes, locked folders or hidden words", () => {
  const items = searchItems([
    scan({ id: "doc", pages: [page({ words: [word("rent", 0.1, 0.1), word("secret", 0.5, 0.5)], marks: [{ x: 0.49, y: 0.49, w: 0.1, h: 0.05 }] })] }),
    scan({ id: "id", kind: "id" }),
    scan({ id: "code", kind: "code" }),
    scan({ id: "locked", folder: "Taxes" }),
  ], ["Taxes"]);
  assert.deepEqual(items.map(({ id }) => id), ["doc"]);
  assert.equal(items[0].title, "Lease");
  assert.ok(items[0].text.includes("rent") && !items[0].text.includes("secret"));
});
