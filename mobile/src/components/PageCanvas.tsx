// The page under your finger, where black boxes and things you added can be picked up, moved and drawn.
import { useRef, useState, type ReactNode } from "react";
import { Image, PanResponder, StyleSheet, View } from "react-native";
import Svg, { G, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { fileUri } from "@/lib/disk";
import { hitAt, shiftBox } from "@/lib/place";
import { useTheme } from "@/lib/theme";
import type { Box, Item, Page, Point } from "@/lib/types";

const INK = "#101f59";
const MIN_SIDE = 0.01;
/** A finger that moved less than this was a tap. */
const TAP = 5;
/** How far next to a small box a finger still counts, in points. */
const REACH = 12;

interface PageCanvasProps {
  readonly page: Page;
  readonly width: number;
  readonly marks: readonly Box[];
  readonly items: readonly Item[];
  /** Which of the two can be picked up. */
  readonly moves: "marks" | "items";
  readonly selected: number | null;
  readonly onSelect: (index: number | null) => void;
  readonly onMove: (index: number, box: Box) => void;
  /** Called for a box drawn on an empty spot. */
  readonly onDraw?: (box: Box) => void;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const between = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

function Drawn({ item, width, height }: { readonly item: Item; readonly width: number; readonly height: number }): ReactNode {
  const [x, y, w, h] = [item.box.x * width, item.box.y * height, item.box.w * width, item.box.h * height];
  if (item.type === "text") {
    const size = (item.turn % 2 ? w : h) * 0.84;
    return <SvgText x={x + w / 2} y={y + h / 2 + size * 0.34} fill={INK} fontSize={size} textAnchor="middle" transform={`rotate(${item.turn * 90} ${x + w / 2} ${y + h / 2})`}>{item.text}</SvgText>;
  }
  return <G>{item.strokes.map((stroke, index) => <Polyline key={index} points={(stroke.length > 1 ? stroke : [stroke[0], stroke[0]]).map((point) => `${x + point.x * w},${y + point.y * h}`).join(" ")} fill="none" stroke={INK} strokeWidth={Math.max(1.5, Math.min(w, h) * 0.04)} strokeLinecap="round" strokeLinejoin="round" />)}</G>;
}

export function PageCanvas(props: PageCanvasProps): ReactNode {
  const { page, width, marks, items, moves, selected } = props;
  const { colors } = useTheme();
  const height = (width * page.height) / page.width;
  const [drag, setDrag] = useState<{ readonly index: number | null; readonly box: Box } | null>(null);
  const live = useRef({ ...props, height, hit: null as number | null, start: { x: 0, y: 0 } as Point, drag });
  live.current = { ...live.current, ...props, height };
  const update = (next: typeof drag): void => {
    live.current.drag = next;
    setDrag(next);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { locationX, locationY } }) => {
        const now = live.current;
        now.start = { x: clamp(locationX / now.width), y: clamp(locationY / now.height) };
        const boxes = now.moves === "marks" ? now.marks : now.items.map(({ box }) => box);
        now.hit = hitAt(boxes, now.start, { x: REACH / now.width, y: REACH / now.height }, now.selected);
      },
      onPanResponderMove: (_event, { dx, dy }) => {
        if (Math.hypot(dx, dy) < TAP && !live.current.drag) return;
        const { width: w, height: h, hit, start, moves: what, onDraw } = live.current;
        const by = { x: dx / w, y: dy / h };
        if (hit !== null) update({ index: hit, box: shiftBox(what === "marks" ? live.current.marks[hit] : live.current.items[hit].box, by) });
        else if (onDraw) update({ index: null, box: between(start, { x: clamp(start.x + by.x), y: clamp(start.y + by.y) }) });
      },
      onPanResponderRelease: () => {
        const { drag: done, hit, onSelect, onMove, onDraw } = live.current;
        update(null);
        if (!done) onSelect(hit);
        else if (done.index !== null) {
          onSelect(done.index);
          onMove(done.index, done.box);
        } else if (done.box.w > MIN_SIDE && done.box.h > MIN_SIDE) onDraw?.(done.box);
      },
      onPanResponderTerminate: () => update(null),
    }),
  ).current;

  const at = (what: PageCanvasProps["moves"], index: number, box: Box): Box => (what === moves && drag?.index === index ? drag.box : box);
  const picked = selected === null ? undefined : moves === "marks" ? marks[selected] : items[selected]?.box;
  const frame = picked && selected !== null ? at(moves, selected, picked) : null;
  const rect = (box: Box) => ({ x: box.x * width, y: box.y * height, width: box.w * width, height: box.h * height });
  return (
    <View style={[styles.sheet, { width, height }]}>
      <Image source={{ uri: fileUri(page.source) }} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} resizeMode="stretch" />
      <View {...pan.panHandlers} accessible accessibilityLabel={moves === "marks" ? `The page, with ${marks.length} black ${marks.length === 1 ? "box" : "boxes"}` : "The page"} accessibilityHint={moves === "marks" ? "Drag to draw a black box" : "Drag something you added to move it"} style={styles.layer}>
        <View pointerEvents="none">
        <Svg width={width} height={height}>
          {marks.map((box, index) => <Rect key={index} {...rect(at("marks", index, box))} fill="#000000" />)}
          {items.map((item, index) => <Drawn key={index} item={{ ...item, box: at("items", index, item.box) }} width={width} height={height} />)}
          {drag && drag.index === null ? <Rect {...rect(drag.box)} fill="#000000" /> : null}
          {frame ? <Rect {...rect(frame)} fill="none" stroke={colors.lamp} strokeWidth={3} /> : null}
        </Svg>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ sheet: { backgroundColor: "#ffffff", overflow: "hidden", borderRadius: 6 }, layer: { ...StyleSheet.absoluteFill, touchAction: "none", userSelect: "none" } as object });
