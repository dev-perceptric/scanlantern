import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmDelete, DELETE_TEXT } from "@/components/dialogs";
import { PageCanvas } from "@/components/PageCanvas";
import { PagePicture } from "@/components/PagePicture";
import { Rule, Tray } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Tool } from "@/components/Tool";
import { Button, Empty, GAP, Segments, Txt } from "@/components/ui";
import { hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { useTheme } from "@/lib/theme";
import { FILTERS, type Box, type Filter } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const FILTER_LABEL: Readonly<Record<Filter, string>> = { clean: "Clean", original: "Original", gray: "Gray", ink: "Ink" };
/** Room for the title bar and the tools. */
const CHROME = 320;
const MIN_PAGE = 240;

export default function PageScreen(): ReactNode {
  const { page: pageId } = useLocalSearchParams<{ page: string }>();
  const scan = useScan();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { editPage, splitPage, turnPage, removePage, add, busy } = useLibrary();
  const { working, run } = useTask("That change didn't save");
  const [mode, setMode] = useState<"view" | "mark" | "filter">("view");
  const [selected, setSelected] = useState<number | null>(null);
  const [before, setBefore] = useState<readonly (readonly Box[])[]>([]);

  const index = scan?.pages.findIndex((item) => item.id === pageId) ?? -1;
  const page = scan?.pages[index];
  if (!scan || !page) return <Screen><Empty icon="document" title="This page is gone">It was deleted.</Empty></Screen>;

  const room = Math.max(MIN_PAGE, height - insets.top - insets.bottom - CHROME);
  const pageWidth = Math.min(width - 2 * GAP, (room * page.width) / page.height);
  const mark = (marks: readonly Box[], undoing = false): void => {
    setBefore(undoing ? before.slice(0, -1) : [...before, page.marks]);
    setSelected(null);
    void run(() => editPage(scan.id, page.id, { marks }));
  };
  const retake = (): void => void run(async () => {
    const next = await add(hasCamera() ? "camera" : "photos", scan.id, page.id);
    if (next) router.back();
  });
  const open = (tool: "sign" | "crop"): void => router.push({ pathname: `/scan/[id]/${tool}`, params: { id: scan.id, page: page.id } });
  const split = (): void => void run(async () => {
    await splitPage(scan.id, page.id);
    router.back();
  });
  const askDelete = (): void =>
    confirmDelete("Delete this page?", DELETE_TEXT, () => {
      router.back();
      void run(() => removePage(scan.id, page.id));
    });

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ title: scan.pages.length > 1 ? `Page ${index + 1} of ${scan.pages.length}` : "Edit page" }} />
      <Tray style={styles.stage}>
        {mode === "mark" ? (
          <PageCanvas page={page} width={pageWidth} marks={page.marks} items={page.items} moves="marks" selected={selected} onSelect={setSelected} onMove={(at, box) => working || mark(page.marks.map((old, other) => (other === at ? box : old)))} onDraw={(box) => working || mark([...page.marks, box])} />
        ) : (
          <PagePicture page={page} label={`Page ${index + 1}`} width={pageWidth}>
            {working ? <View style={styles.cover}><ActivityIndicator size="large" color="#ffffff" />{busy ? <Txt kind="strong" style={styles.white}>{busy}</Txt> : null}</View> : null}
          </PagePicture>
        )}
      </Tray>

      <Rule />
      <View style={[styles.panel, { paddingBottom: insets.bottom + 8 }]}>
        {mode === "mark" ? (
          <>
            <Txt kind="small" style={styles.center}>{selected === null ? "Drag over anything you want to hide. It's blacked out in what you share, and its text is removed too. Tap a box to change it." : "Drag the box to move it, or remove it."}</Txt>
            <View style={styles.pair}>
              {selected === null ? <Button title="Undo" icon="undo" look="plain" disabled={!before.length || working} onPress={() => mark(before[before.length - 1], true)} style={styles.fill} /> : <Button title="Remove box" icon="trash" look="plain" disabled={working} onPress={() => mark(page.marks.filter((_, at) => at !== selected))} style={styles.fill} />}
              <Button title="Find" icon="search" look="plain" disabled={working || selected !== null} onPress={() => { setBefore([]); router.push(`/scan/${scan.id}/private`); }} style={styles.fill} />
              <Button title="Done" busy={working} onPress={() => { setMode("view"); setSelected(null); setBefore([]); }} style={styles.fill} />
            </View>
          </>
        ) : mode === "filter" ? (
          <>
            <Segments options={FILTERS.map((filter) => ({ value: filter, label: FILTER_LABEL[filter] }))} value={page.filter} disabled={working} onChange={(filter) => void run(() => editPage(scan.id, page.id, { filter }))} />
            <Button title="Done" onPress={() => setMode("view")} />
          </>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
            <Tool icon="mark" label="Black out" on={page.marks.length > 0} disabled={working} onPress={() => setMode("mark")} />
            <Tool icon="sign" label="Fill and sign" on={page.items.length > 0} disabled={working} onPress={() => open("sign")} />
            <Tool icon="crop" label="Crop" disabled={working} onPress={() => open("crop")} />
            {page.width > page.height ? <Tool icon="book" label="Split" disabled={working} onPress={split} /> : null}
            <Tool icon="filter" label="Look" disabled={working} onPress={() => setMode("filter")} />
            <Tool icon="turn" label="Turn" disabled={working} onPress={() => void run(() => turnPage(scan.id, page.id))} />
            <Tool icon="camera" label="Retake" disabled={working} onPress={retake} />
            {scan.pages.length > 1 ? <Tool icon="trash" label="Delete" disabled={working} onPress={askDelete} /> : null}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  white: { color: "#ffffff" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", padding: GAP },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: "#00000080", alignItems: "center", justifyContent: "center", gap: 12 },
  panel: { paddingTop: 12, paddingHorizontal: GAP, gap: 12 },
  pair: { flexDirection: "row", gap: 10 },
  tools: { flexGrow: 1, justifyContent: "space-around", gap: 4 },
});
