// Drawing on a page with a finger: boxes to black out, or the strokes of a signature.
import { useRef, useState, type ReactNode } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import Svg, { Polyline, Rect } from "react-native-svg";
import type { Box, Point } from "@/lib/types";

interface DrawProps {
  readonly mode: "box" | "ink";
  readonly color: string;
  readonly strokes?: readonly (readonly Point[])[];
  readonly onBox?: (box: Box) => void;
  readonly onStroke?: (stroke: readonly Point[]) => void;
}

const MIN_SIDE = 0.01;
const INK_WIDTH = 3;
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

const boxFrom = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

export function DrawLayer({ mode, color, strokes = [], onBox, onStroke }: DrawProps): ReactNode {
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [points, setPoints] = useState<readonly Point[]>([]);
  const live = useRef({ size, points, onBox, onStroke, mode });
  live.current = { ...live.current, size, onBox, onStroke, mode };
  const start = useRef<Point>({ x: 0, y: 0 });

  const update = (next: readonly Point[]): void => {
    live.current.points = next;
    setPoints(next);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keeps the page from scrolling or swiping back while someone draws.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { locationX, locationY } }) => {
        start.current = { x: locationX, y: locationY };
        update([{ x: clamp(locationX / live.current.size.width), y: clamp(locationY / live.current.size.height) }]);
      },
      onPanResponderMove: (_event, { dx, dy }) => {
        const { width, height } = live.current.size;
        const point = { x: clamp((start.current.x + dx) / width), y: clamp((start.current.y + dy) / height) };
        update(live.current.mode === "box" ? [live.current.points[0] ?? point, point] : [...live.current.points, point]);
      },
      onPanResponderRelease: () => {
        const drawn = live.current.points;
        update([]);
        if (live.current.mode === "ink") {
          if (drawn.length) live.current.onStroke?.(drawn);
          return;
        }
        const box = drawn.length > 1 ? boxFrom(drawn[0], drawn[drawn.length - 1]) : null;
        if (box && box.w > MIN_SIDE && box.h > MIN_SIDE) live.current.onBox?.(box);
      },
      onPanResponderTerminate: () => update([]),
    }),
  ).current;

  const box = mode === "box" && points.length > 1 ? boxFrom(points[0], points[points.length - 1]) : null;
  const lines = mode === "ink" ? [...strokes, points].filter((line) => line.length) : [];
  return (
    <View {...pan.panHandlers} onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })} style={styles.layer}>
      <Svg width="100%" height="100%" pointerEvents="none">
        {box ? <Rect x={box.x * size.width} y={box.y * size.height} width={box.w * size.width} height={box.h * size.height} fill={color} /> : null}
        {lines.map((line, index) => (
          <Polyline key={index} points={(line.length > 1 ? line : [line[0], line[0]]).map(({ x, y }) => `${x * size.width},${y * size.height}`).join(" ")} fill="none" stroke={color} strokeWidth={INK_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ layer: { ...StyleSheet.absoluteFill, touchAction: "none" } as object });
