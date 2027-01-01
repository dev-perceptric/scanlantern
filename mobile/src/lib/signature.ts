import type { Ink, Page, Point } from "./types";

/** How wide a signature is on the page. */
const PAGE_SHARE = 0.32;
/** Keeps a flat or upright line from having no size at all. */
const MIN_SPAN = 0.02;

const clamp = (value: number, max: number): number => Math.min(Math.max(0, value), Math.max(0, max));

/** Cuts the empty space around the ink and puts it on the page, centered on the spot that was tapped. */
export function placeSignature(strokes: readonly (readonly Point[])[], spot: Point, padRatio: number, page: Pick<Page, "width" | "height">): Ink | null {
  const points = strokes.flat();
  if (!points.length) return null;
  const left = Math.min(...points.map(({ x }) => x));
  const top = Math.min(...points.map(({ y }) => y));
  const spanX = Math.max(MIN_SPAN, Math.max(...points.map(({ x }) => x)) - left);
  const spanY = Math.max(MIN_SPAN, Math.max(...points.map(({ y }) => y)) - top);
  const shape = (spanX * padRatio) / spanY;
  // A tall signature is limited by its height instead, so it can't cover the page.
  const w = Math.min(PAGE_SHARE, (PAGE_SHARE * shape * page.height) / page.width);
  const h = (w * page.width) / page.height / shape;
  return {
    type: "ink",
    box: { x: clamp(spot.x - w / 2, 1 - w), y: clamp(spot.y - h / 2, 1 - h), w, h },
    strokes: strokes.map((stroke) => stroke.map(({ x, y }) => ({ x: (x - left) / spanX, y: (y - top) / spanY }))),
  };
}
