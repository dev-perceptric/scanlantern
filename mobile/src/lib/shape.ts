// Cropping a page by its four corners, and moving what's on it along. No React Native here, so tests can run it.
import type { Box, Corners, Point } from "./types";

/** The whole picture. */
export const WHOLE: Corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

type Grid = readonly [number, number, number, number, number, number, number, number, number];

/** The grid that stretches a square over four corners, the way a photo shows a flat sheet. */
function gridFor([a, b, c, d]: Corners): Grid {
  const [sx, sy] = [a.x - b.x + c.x - d.x, a.y - b.y + c.y - d.y];
  const [dx1, dy1, dx2, dy2] = [b.x - c.x, b.y - c.y, d.x - c.x, d.y - c.y];
  const size = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / size;
  const h = (dx1 * sy - sx * dy1) / size;
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h, 1];
}

/** The grid that undoes another. */
const undo = ([a, b, c, d, e, f, g, h, i]: Grid): Grid => {
  const size = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((value) => value / size) as unknown as Grid; // nine values in, nine out
};

/** Where a point lands, or null when it's so far off that it ends up behind the camera. */
function place([a, b, c, d, e, f, g, h, i]: Grid, { x, y }: Point): Point | null {
  const depth = g * x + h * y + i;
  return depth > 1e-6 ? { x: (a * x + b * y + c) / depth, y: (d * x + e * y + f) / depth } : null;
}

/** Where a point on the page is in the photo it was cut from. */
export const pointOn = (corners: Corners, point: Point): Point => place(gridFor(corners), point) ?? point;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const EVERYTHING: Box = { x: 0, y: 0, w: 1, h: 1 };

/** Where a box ends up after the page is cropped another way. Null when it's no longer on the page. In doubt the box grows, so a black box never uncovers anything. */
export function moveBox(box: Box, from: Corners, to: Corners): Box | null {
  const [out, back] = [gridFor(from), undo(gridFor(to))];
  const corners = [{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, { x: box.x, y: box.y + box.h }];
  const points = corners.map((corner) => {
    const there = place(out, corner);
    return there && place(back, there);
  });
  const good = points.filter((point): point is Point => point !== null);
  if (good.length < points.length) return EVERYTHING;
  const [left, right] = [clamp(Math.min(...good.map(({ x }) => x))), clamp(Math.max(...good.map(({ x }) => x)))];
  const [top, bottom] = [clamp(Math.min(...good.map(({ y }) => y))), clamp(Math.max(...good.map(({ y }) => y)))];
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}

/** A little wider on each side, because cropping a picture rounds to whole dots. */
export function widen({ x, y, w, h }: Box, by = 0.004): Box {
  const [left, top] = [clamp(x - by), clamp(y - by)];
  return { x: left, y: top, w: clamp(x + w + by) - left, h: clamp(y + h + by) - top };
}

/** The same corners after the photo turns a quarter to the right. */
export const turnCorners = (corners: Corners): Corners => {
  const [a, b, c, d] = corners.map(({ x, y }) => ({ x: 1 - y, y: x }));
  return [d, a, b, c];
};

const MIN_AREA = 0.01;
/** True when the corners make a sheet: none crossed over, none folded in, and not too small. */
export function isSheet(corners: Corners): boolean {
  const bends = corners.map((point, index) => {
    const [next, after] = [corners[(index + 1) % 4], corners[(index + 2) % 4]];
    return (next.x - point.x) * (after.y - next.y) - (next.y - point.y) * (after.x - next.x);
  });
  const area = corners.reduce((sum, { x, y }, index) => sum + x * corners[(index + 1) % 4].y - corners[(index + 1) % 4].x * y, 0) / 2;
  return bends.every((bend) => bend > 0) && area > MIN_AREA;
}

/** About the shape of the whole photo, until the photo itself has loaded. */
export function photoShape({ corners, width, height }: { readonly corners: Corners | null; readonly width: number; readonly height: number }): { readonly width: number; readonly height: number } {
  if (!corners) return { width, height };
  const [a, b, c, d] = corners;
  return { width: width / Math.max(0.05, (b.x - a.x + c.x - d.x) / 2), height: height / Math.max(0.05, (d.y - a.y + c.y - b.y) / 2) };
}
