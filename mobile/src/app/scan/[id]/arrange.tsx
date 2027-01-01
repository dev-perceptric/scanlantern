// The order of the pages, and moving or deleting several at once.
import { Stack, useRouter } from "expo-router";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { PanResponder, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmDelete, DELETE_TEXT } from "@/components/dialogs";
import { BarText } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Rule } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Tool } from "@/components/Tool";
import { EDGE, Empty, Icon, TOUCH, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { pageText } from "@/lib/page";
import { moved } from "@/lib/shelf";
import { useTheme } from "@/lib/theme";
import type { Page } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const ROW = 92;
const THUMB = 48;
/** How close to an edge a dragged page starts to scroll the list, and how fast. */
const SCROLL_EDGE = 90;
const SCROLL_STEP = 9;
const FRAME_MS = 16;

interface Drag {
  readonly from: number;
  readonly to: number;
  readonly shift: number;
}

interface GripProps {
  readonly index: number;
  readonly count: number;
  readonly onDrag: (index: number, dy: number, pageY: number) => void;
  readonly onDrop: () => void;
  readonly onStep: (index: number, to: number) => void;
}

function Grip({ index, count, onDrag, onDrop, onStep }: GripProps): ReactNode {
  const { colors } = useTheme();
  const live = useRef({ index, onDrag, onDrop });
  live.current = { index, onDrag, onDrop };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { pageY } }) => live.current.onDrag(live.current.index, 0, pageY),
      onPanResponderMove: (_event, { dy, moveY }) => live.current.onDrag(live.current.index, dy, moveY),
      onPanResponderRelease: () => live.current.onDrop(),
      onPanResponderTerminate: () => live.current.onDrop(),
    }),
  ).current;
  const steps = [{ name: "up", label: "Move up", to: index - 1 }, { name: "down", label: "Move down", to: index + 1 }].filter(({ to }) => to >= 0 && to < count);
  return (
    <View {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={`Move page ${index + 1}`} accessibilityActions={steps.map(({ name, label }) => ({ name, label }))} onAccessibilityAction={({ nativeEvent }) => steps.filter(({ name }) => name === nativeEvent.actionName).forEach(({ to }) => onStep(index, to))} style={styles.grip}>
      <Icon name="handle" size={22} color={colors.text} />
    </View>
  );
}

export default function Arrange(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { change, movePages, removePages } = useLibrary();
  const { working, run } = useTask("The pages didn't move");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The order while it's being saved, so pages don't jump back for a moment. */
  const [order, setOrder] = useState<readonly Page[] | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef({ y: 0, start: 0, top: 0, height: 0, timer: undefined as ReturnType<typeof setInterval> | undefined, speed: 0, dy: 0 });
  if (!scan) return <Screen><Empty icon="document" title="This scan is gone">It was deleted.</Empty></Screen>;

  const pages = order ?? scan.pages;
  const save = (next: readonly Page[]): void => {
    setOrder(next);
    void run(() => change(scan.id, { pages: next })).then(() => setOrder(null));
  };
  const follow = (from: number): void => {
    const shift = scroll.current.dy + scroll.current.y - scroll.current.start;
    const to = Math.min(pages.length - 1, Math.max(0, from + Math.round(shift / ROW)));
    setDrag({ from, to, shift });
  };
  const onDrag = (index: number, dy: number, pageY: number): void => {
    const now = scroll.current;
    if (!now.timer) {
      now.start = now.y;
      // A page held near the top or bottom scrolls the list along.
      now.timer = setInterval(() => {
        if (!now.speed) return;
        const limit = Math.max(0, pages.length * ROW - now.height);
        now.y = Math.min(limit, Math.max(0, now.y + now.speed));
        list.current?.scrollTo({ y: now.y, animated: false });
        follow(index);
      }, FRAME_MS);
    }
    now.dy = dy;
    now.speed = pageY < now.top + SCROLL_EDGE ? -SCROLL_STEP : pageY > now.top + now.height - SCROLL_EDGE ? SCROLL_STEP : 0;
    follow(index);
  };
  const onDrop = (): void => {
    clearInterval(scroll.current.timer);
    scroll.current = { ...scroll.current, timer: undefined, speed: 0, dy: 0 };
    setDrag(null);
    if (drag && drag.from !== drag.to) save(moved(pages, drag.from, drag.to));
  };
  /** Pages between the old and new place make room. */
  const offset = (index: number): number => {
    if (!drag) return 0;
    if (index === drag.from) return drag.shift;
    if (index > drag.from && index <= drag.to) return -ROW;
    return index < drag.from && index >= drag.to ? ROW : 0;
  };
  const toggle = (id: string): void => setPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);
  const all = picked.length === pages.length;
  const toNew = (): void => void run(async () => {
    const made = await movePages(scan.id, picked, null);
    router.dismissTo("/");
    router.push(`/scan/${made.id}`);
  });
  const askDelete = (): void =>
    confirmDelete(picked.length === 1 ? "Delete this page?" : `Delete ${picked.length} pages?`, DELETE_TEXT, () => void run(async () => {
      await removePages(scan.id, picked);
      setPicked([]);
    }));

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ title: picked.length ? `${picked.length} picked` : "Arrange pages", headerRight: () => <BarText title={all ? "Pick none" : "Pick all"} onPress={() => setPicked(all ? [] : pages.map(({ id }) => id))} /> }} />
      <View ref={frame} style={styles.fill}>
      <ScrollView
        ref={list}
        scrollEnabled={!drag}
        scrollEventThrottle={FRAME_MS}
        onScroll={({ nativeEvent }) => {
          if (!scroll.current.timer) scroll.current.y = nativeEvent.contentOffset.y;
        }}
        onLayout={({ nativeEvent: { layout } }) => {
          scroll.current.height = layout.height;
          frame.current?.measureInWindow((_x, y) => void (scroll.current.top = y));
        }}
        style={styles.fill}
      >
        {pages.map((page, index) => {
          const on = picked.includes(page.id);
          const lifted = drag?.from === index;
          const text = pageText(page).replace(/\s+/g, " ").slice(0, 90);
          return (
            <View key={page.id} style={[styles.row, { backgroundColor: lifted ? colors.raised : colors.ground, borderColor: colors.line, transform: [{ translateY: offset(index) }] }, lifted && styles.lifted]}>
              <Pressable accessibilityRole="checkbox" accessibilityLabel={`Page ${index + 1}. ${text}`} accessibilityState={{ checked: on }} onPress={() => toggle(page.id)} style={styles.pick}>
                <Icon name={on ? "select" : "circle"} size={24} color={on ? colors.accent : colors.text} />
                <View style={styles.thumb}><PagePicture page={page} label="" width={Math.min(THUMB, ((ROW - 20) * page.width) / page.height)} /></View>
                <View style={styles.fill}>
                  <Txt kind="strong">{`Page ${index + 1}`}</Txt>
                  <Txt kind="small" numberOfLines={2}>{text || "No text"}</Txt>
                </View>
              </Pressable>
              {pages.length > 1 ? <Grip index={index} count={pages.length} onDrag={onDrag} onDrop={onDrop} onStep={(from, to) => save(moved(pages, from, to))} /> : null}
            </View>
          );
        })}
      </ScrollView>
      </View>
      <Rule />
      <View style={[styles.tools, { paddingBottom: insets.bottom + 8 }]}>
        {picked.length ? (
          <>
            <Tool icon="document" label="New scan" disabled={working || all} onPress={toNew} />
            <Tool icon="pages" label="To another" disabled={working} onPress={() => router.push({ pathname: "/scan/[id]/move", params: { id: scan.id, pages: picked.join() } })} />
            <Tool icon="trash" label="Delete" disabled={working || all} onPress={askDelete} />
          </>
        ) : <Txt kind="small" style={styles.hint}>Drag the lines on the right to change the order. Tap pages to move or delete several together.</Txt>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { height: ROW, paddingLeft: EDGE, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  lifted: { zIndex: 1, shadowColor: "#000000", shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  pick: { flex: 1, minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 14 },
  thumb: { width: THUMB, alignItems: "center" },
  grip: { width: 64, height: ROW, alignItems: "center", justifyContent: "center", touchAction: "none" } as object,
  tools: { minHeight: 76, paddingTop: 10, paddingHorizontal: EDGE, flexDirection: "row", justifyContent: "space-around", alignItems: "center" },
  hint: { textAlign: "center" },
});
