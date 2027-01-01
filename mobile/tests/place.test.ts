import { test } from "node:test";
import assert from "node:assert/strict";
import { overlaps } from "../src/lib/page";
import { freeSpot, hitAt, placeSign, placeText, scaleBox, shiftBox } from "../src/lib/place";

const page = { width: 1000, height: 1400 };
const inside = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): boolean => x >= 0 && y >= 0 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9;

test("things stay on the page when they're moved, grown or placed at an edge", () => {
  const box = { x: 0.8, y: 0.9, w: 0.1, h: 0.05 };
  assert.ok(inside(shiftBox(box, { x: 5, y: 5 })) && inside(shiftBox(box, { x: -5, y: -5 })));
  assert.ok(inside(scaleBox(box, 50)) && scaleBox(box, 0.00001).w > 0.01);
  const grown = scaleBox(box, 2);
  assert.ok(Math.abs(grown.w / grown.h - 2) < 1e-9);
  assert.ok(inside(placeSign("check", { x: 1, y: 1 }, page).box));
  const long = placeText("A very long line of text that would never fit on the page at its usual size, so it gets smaller", { x: 0.9, y: 0.5 }, page);
  assert.ok(inside(long.box) && long.box.w < 0.91 && long.box.h < 0.022);
});

test("a finger picks the chosen box first, then the one on top", () => {
  const boxes = [{ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }, { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }];
  const reach = { x: 0.01, y: 0.01 };
  assert.deepEqual([hitAt(boxes, { x: 0.4, y: 0.4 }, reach, null), hitAt(boxes, { x: 0.4, y: 0.4 }, reach, 0), hitAt(boxes, { x: 0.9, y: 0.9 }, reach, 0)], [1, 0, null]);
});

test("new things land on an empty spot", () => {
  const words = Array.from({ length: 10 }, (_, line) => ({ text: "x", line, x: 0.05, y: line * 0.06, w: 0.9, h: 0.04 }));
  const first = placeText("1 Jan 2027", freeSpot({ words, marks: [] }, []), page);
  const second = placeSign("check", freeSpot({ words, marks: [] }, [first]), page);
  assert.ok(!words.some((word) => overlaps(word, first.box) || overlaps(word, second.box)) && !overlaps(first.box, second.box));
});
