import { test } from "node:test";
import assert from "node:assert/strict";
import { isDone, readPages } from "../src/lib/intake";
import type { Page, Scan } from "../src/lib/types";

const page = (source: string): Page => ({ id: source, source, picture: `${source}-look`, width: 10, height: 14, filter: "clean", marks: [], items: [], original: null, corners: null, wordsAt: 0, words: [], codes: [], changedAt: 0, was: [] });
const scan = (more: Partial<Scan>): Scan => ({ id: "s", kind: "document", title: "s", named: false, createdAt: 0, changedAt: 0, stamps: {}, deletedAt: null, pages: [], deletedPages: [], gonePages: [], codes: [], receipt: null, contact: null, expiry: null, folder: null, favorite: false, ...more });
const broken = async (): Promise<Page> => {
  throw new Error("no");
};

test("one page that can't be read doesn't lose the others", async () => {
  const seen: number[] = [];
  const result = await readPages(["a", "b", "c"], { read: (source) => (source === "b" ? broken() : Promise.resolve(page(source))), plain: async (source) => ({ ...page(source), picture: "plain" }), onPage: (number) => seen.push(number) });
  assert.deepEqual(result.pages.map(({ picture }) => picture), ["a-look", "plain", "c-look"]);
  assert.deepEqual([result.lost, seen], [[], [1, 2, 3]]);
});

test("a picture that can't be opened at all is left out and counted", async () => {
  const result = await readPages(["a", "b"], { read: (source) => (source === "b" ? broken() : Promise.resolve(page(source))), plain: broken, onPage: () => undefined });
  assert.deepEqual([result.pages.map(({ id }) => id), result.lost], [["a"], ["b"]]);
});

test("pages that reached a scan aren't added again", () => {
  const job = { id: "j", files: ["a", "b"], crops: {}, filter: "clean", toScan: null, instead: null, tries: 0, at: 0 } as const;
  assert.equal(isDone(job, [scan({ pages: [page("z")] })]), false);
  assert.equal(isDone(job, [scan({ pages: [page("b")] })]), true);
  assert.equal(isDone(job, [scan({ deletedPages: [{ ...page("a"), deletedAt: 1, place: 0 }] })]), true);
});
