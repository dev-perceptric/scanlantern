import { test } from "node:test";
import assert from "node:assert/strict";
import { contactOf } from "../src/lib/contact";
import { rotateBox, rotateItem, shareableWords } from "../src/lib/page";
import { retypeLine } from "../src/lib/retype";
import { isSheet, moveBox, turnCorners, WHOLE } from "../src/lib/shape";
import { arranged, copyName, EVERYTHING, folderNamed, foldersOf, moved } from "../src/lib/shelf";
import type { Box, Corners, Item, Page, Scan, Word } from "../src/lib/types";
import { mergeScans, revise, withoutMoved, withReplaced } from "../src/lib/versions";

const word = (text: string, line: number, x: number, w = 0.1): Word => ({ text, line, x, y: 0.1 * (line + 1), w, h: 0.05 });
const page = (id: string, more: Partial<Page> = {}): Page => ({ id, source: `${id}.jpg`, original: null, corners: null, picture: `${id}-look.jpg`, width: 10, height: 14, filter: "clean", marks: [], items: [], words: [], wordsAt: 0, codes: [], changedAt: 0, was: [], ...more });
const scan = (id: string, more: Partial<Scan> = {}): Scan => ({ id, kind: "document", title: id, named: false, createdAt: 1, changedAt: 1, stamps: {}, deletedAt: null, pages: [], deletedPages: [], gonePages: [], codes: [], receipt: null, contact: null, expiry: null, folder: null, favorite: false, ...more });
const near = (a: Box | null, b: Box): void => {
  assert.ok(a);
  for (const side of ["x", "y", "w", "h"] as const) assert.ok(Math.abs(a[side] - b[side]) < 1e-6, `${side}: ${a[side]} instead of ${b[side]}`);
};

test("filters, sorts and finds folders", () => {
  const scans = [scan("b10", { folder: "Taxes", createdAt: 3 }), scan("b9", { favorite: true, createdAt: 2, changedAt: 9 }), scan("a", { kind: "receipt", folder: "Home", createdAt: 1 })];
  const ids = (view: Partial<typeof EVERYTHING>): string => arranged(scans, { ...EVERYTHING, ...view }).map(({ id }) => id).join();
  assert.deepEqual([ids({}), ids({ sort: "oldest" }), ids({ sort: "name" }), ids({ sort: "changed" })], ["b10,b9,a", "a,b9,b10", "a,b9,b10", "b9,b10,a"]);
  assert.deepEqual([ids({ folder: "Taxes" }), ids({ favorites: true }), ids({ kind: "receipt" }), ids({ kind: "receipt", favorites: true })], ["b10", "b9", "a", ""]);
  assert.deepEqual(foldersOf(scans), ["Home", "Taxes"]);
  assert.deepEqual([folderNamed(" taxes ", ["Taxes"]), folderNamed("  ", ["Taxes"]), folderNamed("Work", [])], ["Taxes", null, "Work"]);
});

test("names copies and moves things around", () => {
  assert.deepEqual([copyName("Lease", []), copyName("Lease copy", ["Lease", "Lease copy"]), copyName("Lease", ["Lease copy", "Lease copy 2"])], ["Lease copy", "Lease copy 2", "Lease copy 3"]);
  assert.deepEqual([moved(["a", "b", "c"], 0, 2), moved(["a", "b", "c"], 2, 0), moved(["a", "b"], 1, 1)], [["b", "c", "a"], ["c", "a", "b"], ["a", "b"]]);
});

test("a black box stays on the same spot when the crop changes", () => {
  const half: Corners = [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }];
  near(moveBox({ x: 0.1, y: 0.2, w: 0.2, h: 0.1 }, WHOLE, half), { x: 0.2, y: 0.2, w: 0.4, h: 0.1 });
  near(moveBox({ x: 0.2, y: 0.2, w: 0.4, h: 0.1 }, half, WHOLE), { x: 0.1, y: 0.2, w: 0.2, h: 0.1 });
  assert.equal(moveBox({ x: 0.7, y: 0.2, w: 0.2, h: 0.1 }, WHOLE, half), null);
  near(moveBox({ x: 0.4, y: 0, w: 0.3, h: 1 }, WHOLE, half), { x: 0.8, y: 0, w: 0.2, h: 1 });
});

test("a slanted crop keeps every hidden point hidden", () => {
  let seed = 7;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const corner = (x: number, y: number) => ({ x: x + (random() - 0.5) * 0.3, y: y + (random() - 0.5) * 0.3 });
  const quad = (): Corners => [corner(0.2, 0.2), corner(0.8, 0.2), corner(0.8, 0.8), corner(0.2, 0.8)];
  for (let round = 0; round < 300; round += 1) {
    const [from, to] = [quad(), quad()];
    const box = { x: random() * 0.7, y: random() * 0.7, w: 0.3, h: 0.2 };
    const there = moveBox(box, from, to);
    // A tiny box inside the hidden part has to land inside the moved one.
    for (let dot = 0; dot < 8; dot += 1) {
      const small = moveBox({ x: box.x + random() * 0.29, y: box.y + random() * 0.19, w: 0.001, h: 0.001 }, from, to);
      if (!small) continue;
      assert.ok(there && small.x >= there.x - 1e-9 && small.y >= there.y - 1e-9 && small.x + small.w <= there.x + there.w + 1e-9 && small.y + small.h <= there.y + there.h + 1e-9);
    }
  }
});

test("turning a cropped photo gives the same page, turned", () => {
  const corners: Corners = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.2, y: 0.8 }];
  const box = { x: 0.3, y: 0.4, w: 0.1, h: 0.2 };
  const onPhoto = moveBox(box, corners, WHOLE);
  assert.ok(onPhoto);
  near(moveBox(rotateBox(box), turnCorners(corners), WHOLE), rotateBox(onPhoto));
});

test("crossed, folded and tiny corners aren't a sheet", () => {
  const [a, b, c, d] = WHOLE;
  assert.deepEqual([isSheet(WHOLE), isSheet([b, a, c, d]), isSheet([a, b, { x: 0.1, y: 0.1 }, d]), isSheet([a, { x: 0.05, y: 0 }, { x: 0.05, y: 0.05 }, { x: 0, y: 0.05 }])], [true, false, false, false]);
});

test("turned text and ink come back after four turns", () => {
  const items: readonly Item[] = [{ type: "text", box: { x: 0.1, y: 0.2, w: 0.3, h: 0.05 }, text: "1 Feb", turn: 0 }, { type: "ink", box: { x: 0.5, y: 0.5, w: 0.2, h: 0.1 }, strokes: [[{ x: 0, y: 0.25 }]] }];
  assert.equal(rotateItem(items[0]).type === "text" && (rotateItem(items[0]) as { turn: number }).turn, 1);
  const back = items.map((item) => [0, 1, 2, 3].reduce(rotateItem, item));
  back.forEach((item, index) => near(item.box, items[index].box));
  assert.equal((back[0] as { turn: number }).turn, 0);
});

test("a corrected line keeps its words in place", () => {
  const words = [word("Total", 0, 0.1), word("l2.50", 0, 0.3), word("EUR", 0, 0.5), word("Thanks", 1, 0.1)];
  const text = (list: readonly Word[]): string => list.map((item) => item.text).join(" ");
  const fixed = retypeLine({ words, marks: [] }, 0, "Total 12.50 EUR");
  assert.equal(text(fixed), "Total 12.50 EUR Thanks");
  assert.deepEqual([fixed[1].x, fixed[1].w], [0.3, 0.1]);
  const split = retypeLine({ words, marks: [] }, 0, "Total 12 .50 EUR");
  assert.equal(text(split), "Total 12 .50 EUR Thanks");
  assert.ok(split[1].x === 0.3 && split[2].x > 0.3 && split[2].x + split[2].w < 0.401);
  assert.equal(text(retypeLine({ words, marks: [] }, 0, "The Total l2.50 EUR")), "The Total l2.50 EUR Thanks");
  assert.equal(text(retypeLine({ words, marks: [] }, 0, "Total l2.50 EUR paid")), "Total l2.50 EUR paid Thanks");
  assert.equal(text(retypeLine({ words, marks: [] }, 0, "New")), "New Thanks");
  assert.equal(text(retypeLine({ words, marks: [] }, 0, " ")), "Thanks");
  assert.equal(text(retypeLine({ words, marks: [] }, 1, "Thank you")), "Total l2.50 EUR Thank you");
});

test("correcting a line never touches or shows its blacked-out words", () => {
  const words = [word("Name", 0, 0.1), word("SECRET", 0, 0.3), word("signed", 0, 0.5)];
  const marks = [{ x: 0.29, y: 0.09, w: 0.12, h: 0.07 }];
  const next = retypeLine({ words, marks }, 0, "Name: signed here");
  assert.ok(next.some(({ text }) => text === "SECRET"));
  assert.equal(shareableWords({ words: next, marks }).map(({ text }) => text).join(" "), "Name: signed here");
});

test("typed card details lose what gets blacked out later", () => {
  const typed = { name: "Anna Sample", job: null, company: "Northwind", phones: [{ type: "CELL", number: "555 0199" }], emails: [], website: null, address: null } as const;
  const words = [word("Anna", 0, 0.1), word("0199", 1, 0.1), word("Northwind", 2, 0.1)];
  const open = scan("c", { contact: typed, pages: [page("p", { words })] });
  assert.deepEqual(contactOf(open), typed);
  const hidden = contactOf({ ...open, pages: [page("p", { words, marks: [{ x: 0, y: 0.17, w: 1, h: 0.08 }] })] });
  assert.deepEqual([hidden.name, hidden.phones.length, hidden.company], ["Anna Sample", 0, "Northwind"]);
});

test("folder, favorite and card edits from two phones are all kept", () => {
  const base = scan("s", { pages: [page("p", { words: [word("He1lo", 0, 0.1)] })] });
  const a = revise(base, { ...base, folder: "Taxes" }, 5);
  const b = revise(base, { ...base, favorite: true, pages: [{ ...base.pages[0], words: [word("Hello", 0, 0.1)], wordsAt: 6 }] }, 6);
  const c = revise(base, { ...base, pages: [{ ...base.pages[0], picture: "new.jpg", filter: "gray" }] }, 7);
  for (const merged of [mergeScans(mergeScans(a, b), c), mergeScans(c, mergeScans(b, a))]) {
    assert.deepEqual([merged.folder, merged.favorite, merged.pages[0].picture, merged.pages[0].words[0].text, merged.deletedPages.length], ["Taxes", true, "new.jpg", "Hello", 0]);
  }
});

test("a new photo of a page takes its place, and moved pages don't come back", () => {
  const base = scan("s", { pages: [page("a"), page("b"), page("c")] });
  const retaken = withReplaced(base, "b", [page("n")], 5);
  assert.deepEqual([retaken.pages.map(({ id }) => id).join(), retaken.deletedPages[0].id, retaken.deletedPages[0].place], ["a,n,c", "b", 1]);
  const gone = revise(base, withoutMoved(base, ["a"]), 5);
  assert.deepEqual(mergeScans(gone, base).pages.map(({ id }) => id), ["b", "c"]);
});
