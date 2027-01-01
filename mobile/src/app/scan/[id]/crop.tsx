// Cutting a page out again, by dragging its four corners.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Image, PanResponder, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Polygon } from "react-native-svg";
import { BarText } from "@/components/header";
import { Tray } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Button, EDGE, Empty, GAP, Txt } from "@/components/ui";
import { fileUri } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { isSheet, photoShape, WHOLE } from "@/lib/shape";
import { useTheme } from "@/lib/theme";
import type { Corners, Point } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const CHROME = 300;
const MIN_PAGE = 260;
const HANDLE = 44;
const NAMES = ["Top left corner", "Top right corner", "Bottom right corner", "Bottom left corner"] as const;
/** How far VoiceOver moves a corner at a time. */
const NUDGE = 0.02;
const NUDGES: Readonly<Record<string, Point>> = { left: { x: -NUDGE, y: 0 }, right: { x: NUDGE, y: 0 }, up: { x: 0, y: -NUDGE }, down: { x: 0, y: NUDGE } };
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

function Handle({ index, corners, width, height, onMove }: { readonly index: number; readonly corners: Corners; readonly width: number; readonly height: number; readonly onMove: (index: number, to: Point) => void }): ReactNode {
  const { colors } = useTheme();
  const point = corners[index];
  const live = useRef({ point, start: point, width, height, onMove });
  live.current = { ...live.current, point, width, height, onMove };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => void (live.current.start = live.current.point),
      onPanResponderMove: (_event, { dx, dy }) => live.current.onMove(index, { x: clamp(live.current.start.x + dx / live.current.width), y: clamp(live.current.start.y + dy / live.current.height) }),
    }),
  ).current;
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={NAMES[index]}
      accessibilityActions={Object.keys(NUDGES).map((name) => ({ name, label: `Move ${name}` }))}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => NUDGES[actionName] && onMove(index, { x: clamp(point.x + NUDGES[actionName].x), y: clamp(point.y + NUDGES[actionName].y) })}
      style={[styles.handle, { left: point.x * width - HANDLE / 2, top: point.y * height - HANDLE / 2 }]}
    >
      <View style={[styles.dot, { backgroundColor: colors.lamp }]} />
    </View>
  );
}

export default function Crop(): ReactNode {
  const { page: pageId } = useLocalSearchParams<{ page: string }>();
  const scan = useScan();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const { cropPage } = useLibrary();
  const { working, run } = useTask("The crop didn't save");
  const page = scan?.pages.find((item) => item.id === pageId);
  const [corners, setCorners] = useState<Corners>(page?.corners ?? WHOLE);
  const [photo, setPhoto] = useState<{ readonly width: number; readonly height: number } | null>(null);
  if (!scan || !page) return <Screen><Empty icon="document" title="This page is gone">It was deleted.</Empty></Screen>;

  const shape = photo ?? photoShape(page);
  const room = Math.max(MIN_PAGE, window.height - insets.bottom - CHROME);
  const width = Math.min(window.width - 2 * (EDGE + GAP), (room * shape.width) / shape.height);
  const height = (width * shape.height) / shape.width;
  const good = isSheet(corners);
  const save = (): Promise<void> =>
    run(async () => {
      await cropPage(scan.id, page.id, corners);
      router.back();
    });
  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />, headerRight: () => <BarText title={working ? "Saving" : "Save"} strong disabled={!good || working || corners === (page.corners ?? WHOLE)} onPress={() => void save()} /> }} />
      <Tray style={styles.stage}>
        <View style={{ width, height }}>
          <Image source={{ uri: fileUri(page.original ?? page.source) }} onLoad={({ nativeEvent }) => nativeEvent.source?.width && setPhoto({ width: nativeEvent.source.width, height: nativeEvent.source.height })} accessibilityLabel="The whole photo" style={StyleSheet.absoluteFill} resizeMode="stretch" />
          <Svg width={width} height={height} pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Polygon points={corners.map(({ x, y }) => `${x * width},${y * height}`).join(" ")} fill={colors.lamp} fillOpacity={0.18} stroke={good ? colors.action : colors.tone.danger} strokeWidth={2.5} />
          </Svg>
          {corners.map((_, index) => <Handle key={index} index={index} corners={corners} width={width} height={height} onMove={(at, to) => setCorners((now) => now.map((corner, other) => (other === at ? to : corner)) as unknown as Corners)} />)}
        </View>
      </Tray>
      <View style={[styles.panel, { paddingBottom: insets.bottom + 12 }]}>
        <Txt kind="small" style={styles.center}>{good ? "Drag each corner to a corner of your page. Black boxes and signatures stay where they are." : "These corners cross each other. Move them until they go around the page."}</Txt>
        <Button title="Use the whole photo" look="plain" disabled={working} onPress={() => setCorners(WHOLE)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", padding: GAP },
  panel: { padding: GAP, gap: 12 },
  handle: { position: "absolute", width: HANDLE, height: HANDLE, alignItems: "center", justifyContent: "center", touchAction: "none" } as object,
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: "#ffffff", shadowColor: "#000000", shadowOpacity: 0.4, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
});
