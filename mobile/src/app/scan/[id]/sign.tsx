// Filling in a page: signatures, initials, dates, text and check marks.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { askName, confirmDelete } from "@/components/dialogs";
import { DrawLayer } from "@/components/DrawLayer";
import { BarText } from "@/components/header";
import { PageCanvas } from "@/components/PageCanvas";
import { Rule, Tray } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Tool } from "@/components/Tool";
import { Button, EDGE, Empty, GAP, Row, Rows, Segments, Txt } from "@/components/ui";
import { newId } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { freeSpot, placeSign, placeText, scaleBox } from "@/lib/place";
import { useSavedInk, type SavedInk } from "@/lib/saved-ink";
import { placeSignature } from "@/lib/signature";
import { useTheme } from "@/lib/theme";
import type { Box, Item, Point } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const PAD_RATIO = 2;
const INK = "#101f59";
/** Near the bottom right, where forms usually want a signature. */
const SIGN_SPOT: Point = { x: 0.7, y: 0.85 };
/** Initials are smaller than a signature. */
const INITIALS_SIZE = 0.5;
const CHROME = 300;
const MIN_PAGE = 260;
const STEP = 1.25;

type Name = SavedInk["name"];
type Strokes = readonly (readonly Point[])[];

/** The pad for a new signature, with the saved ones above it. */
function InkPanel({ onUse, onClose }: { readonly onUse: (strokes: Strokes, name: Name) => void; readonly onClose: () => void }): ReactNode {
  const { colors } = useTheme();
  const { saved, keep, forget } = useSavedInk();
  const { working, run } = useTask("The signature didn't save");
  const [name, setName] = useState<Name>("Signature");
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [keeping, setKeeping] = useState(true);
  const use = (): Promise<void> =>
    run(async () => {
      if (keeping) await keep({ id: newId(), name, strokes });
      onUse(strokes, name);
    });
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Back" onPress={onClose} />, headerRight: () => <BarText title="Use" strong disabled={!strokes.length || working} onPress={() => void use()} /> }} />
      <Screen>
        {saved.length ? (
          <Rows
            items={saved}
            keyOf={({ id }) => id}
            render={(ink) => (
              <Row chevron={false} label={`Use this ${ink.name.toLowerCase()}`} onPress={() => onUse(ink.strokes, ink.name)} right={<Button title="Delete" look="danger" onPress={() => confirmDelete(`Delete this ${ink.name.toLowerCase()}?`, "Pages you already signed stay signed.", () => void run(() => forget(ink.id)))} />}>
                <View pointerEvents="none" style={styles.sample}><DrawLayer mode="ink" color={INK} strokes={ink.strokes} /></View>
              </Row>
            )}
          />
        ) : null}
        <Segments options={[{ value: "Signature", label: "Signature" }, { value: "Initials", label: "Initials" }]} value={name} onChange={setName} />
        <View style={[styles.pad, { borderColor: colors.lineStrong }]} accessible accessibilityLabel="Signature pad" accessibilityHint="Draw with one finger">
          <DrawLayer mode="ink" color={INK} strokes={strokes} onStroke={(stroke) => setStrokes((now) => [...now, stroke])} />
        </View>
        <Row right={<Switch accessibilityLabel="Save for next time" value={keeping} onValueChange={setKeeping} trackColor={{ true: colors.toggle }} />}>
          <Txt kind="strong">Save for next time</Txt>
          <Txt kind="small">It stays on this iPhone, and a backup or iCloud never includes it.</Txt>
        </Row>
        <Button title="Start over" icon="undo" look="plain" disabled={!strokes.length} onPress={() => setStrokes([])} />
      </Screen>
    </>
  );
}

export default function Fill(): ReactNode {
  const { page: pageId } = useLocalSearchParams<{ page: string }>();
  const scan = useScan();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { editPage } = useLibrary();
  const { working, run } = useTask("The page didn't save");
  const page = scan?.pages.find((item) => item.id === pageId);
  const [items, setItems] = useState<readonly Item[]>(page?.items ?? []);
  const [selected, setSelected] = useState<number | null>(null);
  const [drawing, setDrawing] = useState(false);
  if (!scan || !page) return <Screen><Empty icon="document" title="This page is gone">It was deleted.</Empty></Screen>;

  const add = (item: Item): void => {
    setItems([...items, item]);
    setSelected(items.length);
  };
  const reshape = (index: number, box: Box): void => setItems(items.map((item, at) => (at === index ? { ...item, box } : item)));
  const useInk = (strokes: Strokes, name: Name): void => {
    const ink = placeSignature(strokes, SIGN_SPOT, PAD_RATIO, page);
    if (ink) add(name === "Initials" ? { ...ink, box: scaleBox(ink.box, INITIALS_SIZE) } : ink);
    setDrawing(false);
  };
  const type = async (): Promise<void> => {
    const text = (await askName("Add text", "It goes on the page as one line. You can move it afterwards."))?.replace(/\s+/g, " ").trim();
    if (text) add(placeText(text, freeSpot(page, items), page));
  };
  const today = (): string => new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const save = (): Promise<void> =>
    run(async () => {
      await editPage(scan.id, page.id, { items });
      router.back();
    });
  if (drawing) return <InkPanel onUse={useInk} onClose={() => setDrawing(false)} />;

  const room = Math.max(MIN_PAGE, height - insets.bottom - CHROME);
  const pageWidth = Math.min(width - 2 * EDGE, (room * page.width) / page.height);
  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />, headerRight: () => <BarText title={working ? "Saving" : "Save"} strong disabled={items === page.items || working} onPress={() => void save()} /> }} />
      <Tray style={styles.stage}>
        <PageCanvas page={page} width={pageWidth} marks={page.marks} items={items} moves="items" selected={selected} onSelect={setSelected} onMove={reshape} />
      </Tray>
      <Rule />
      <View style={[styles.panel, { paddingBottom: (Platform.OS === "web" ? 0 : insets.bottom) + 8 }]}>
        <Txt kind="small" style={styles.center}>{selected === null ? "Add something, then drag it where it belongs." : "Drag it into place, or change its size."}</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
          {selected === null ? (
            <>
              <Tool icon="sign" label="Signature" onPress={() => setDrawing(true)} />
              <Tool icon="text" label="Text" onPress={() => void type()} />
              <Tool icon="calendar" label="Date" onPress={() => add(placeText(today(), freeSpot(page, items), page))} />
              <Tool icon="check" label="Check" onPress={() => add(placeSign("check", freeSpot(page, items), page))} />
              <Tool icon="close" label="Cross" onPress={() => add(placeSign("cross", freeSpot(page, items), page))} />
            </>
          ) : (
            <>
              <Tool icon="larger" label="Larger" onPress={() => reshape(selected, scaleBox(items[selected].box, STEP))} />
              <Tool icon="smaller" label="Smaller" onPress={() => reshape(selected, scaleBox(items[selected].box, 1 / STEP))} />
              <Tool icon="trash" label="Remove" onPress={() => { setItems(items.filter((_, index) => index !== selected)); setSelected(null); }} />
              <Tool icon="check" label="Done" onPress={() => setSelected(null)} />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", padding: GAP },
  panel: { paddingTop: 12, paddingHorizontal: GAP, gap: 8 },
  tools: { flexGrow: 1, justifyContent: "space-around", gap: 4 },
  pad: { width: "100%", aspectRatio: PAD_RATIO, borderRadius: 14, borderWidth: 1, backgroundColor: "#ffffff", overflow: "hidden" },
  sample: { width: 140, height: 70, borderRadius: 10, backgroundColor: "#ffffff", overflow: "hidden" },
});
