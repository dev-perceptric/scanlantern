import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DrawLayer } from "@/components/DrawLayer";
import { confirmDelete } from "@/components/dialogs";
import { PagePicture } from "@/components/PagePicture";
import { Screen } from "@/components/Screen";
import { Button, Empty, GAP, Icon, TOUCH, Txt, type IconName } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { move } from "@/lib/page";
import { useTheme } from "@/lib/theme";
import { FILTERS, type Filter } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const FILTER_LABEL: Readonly<Record<Filter, string>> = { clean: "Clean", original: "Original", gray: "Gray", ink: "Black and white" };
/** Room for the title bar and the tools. */
const CHROME = 320;
const MIN_PAGE = 240;

function Tool({ icon, label, onPress, disabled = false, on = false }: { readonly icon: IconName; readonly label: string; readonly onPress: () => void; readonly disabled?: boolean; readonly on?: boolean }): ReactNode {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: on }} disabled={disabled} onPress={onPress} style={[styles.tool, on && { backgroundColor: colors.pressed }, disabled && styles.off]}>
      <Icon name={icon} size={22} color={on ? colors.lampInk : colors.title} />
      <Txt kind="label" shade={on ? "lampInk" : "text"} numberOfLines={1} maxFontSizeMultiplier={1.4}>{label}</Txt>
    </Pressable>
  );
}

export default function PageScreen(): ReactNode {
  const { page: pageId } = useLocalSearchParams<{ page: string }>();
  const scan = useScan();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { editPage, turnPage, removePage, change } = useLibrary();
  const { working, run } = useTask("That change didn't save");
  const [mode, setMode] = useState<"view" | "mark" | "filter">("view");

  const index = scan?.pages.findIndex((item) => item.id === pageId) ?? -1;
  const page = scan?.pages[index];
  if (!scan || !page) return <Screen><Empty icon="document" title="This page is gone">It was deleted from this iPhone.</Empty></Screen>;

  const room = Math.max(MIN_PAGE, height - insets.top - insets.bottom - CHROME);
  const pageWidth = Math.min(width - 2 * GAP, (room * page.width) / page.height);
  const shift = (by: -1 | 1): void => void run(() => change(scan.id, { pages: move(scan.pages, index, by) }));
  const askDelete = (): void =>
    confirmDelete("Delete this page?", "It's removed from this iPhone for good.", () => {
      router.back();
      void run(() => removePage(scan.id, page.id));
    });

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ title: scan.pages.length > 1 ? `Page ${index + 1} of ${scan.pages.length}` : "Edit page" }} />
      <View style={styles.stage}>
        <PagePicture page={page} label={`Page ${index + 1}`} width={pageWidth}>
          {mode === "mark" && !working ? <DrawLayer mode="box" color="#000000" onBox={(box) => void run(() => editPage(scan.id, page.id, { marks: [...page.marks, box] }))} /> : null}
          {working ? <View style={styles.cover}><ActivityIndicator size="large" color="#ffffff" /></View> : null}
        </PagePicture>
      </View>

      <View style={[styles.panel, { borderColor: colors.line, paddingBottom: insets.bottom + 8 }]}>
        {mode === "mark" ? (
          <>
            <Txt kind="small" style={styles.center}>{"Drag over anything you want to hide. It's blacked out in what you share, and its text is removed too."}</Txt>
            <View style={styles.pair}>
              <Button title="Undo" icon="undo" look="plain" disabled={!page.marks.length || working} onPress={() => void run(() => editPage(scan.id, page.id, { marks: page.marks.slice(0, -1) }))} style={styles.fill} />
              <Button title="Done" onPress={() => setMode("view")} style={styles.fill} />
            </View>
          </>
        ) : mode === "filter" ? (
          <>
            <View style={styles.filters}>
              {FILTERS.map((filter) => <Button key={filter} title={FILTER_LABEL[filter]} look={page.filter === filter ? "lamp" : "plain"} disabled={working} onPress={() => void run(() => editPage(scan.id, page.id, { filter }))} style={styles.filter} />)}
            </View>
            <Button title="Done" look="text" onPress={() => setMode("view")} />
          </>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
            <Tool icon="mark" label="Black out" on={page.marks.length > 0} disabled={working} onPress={() => setMode("mark")} />
            <Tool icon="sign" label="Sign" on={page.signature !== null} disabled={working} onPress={() => router.push({ pathname: "/scan/[id]/sign", params: { id: scan.id, page: page.id } })} />
            <Tool icon="filter" label="Look" disabled={working} onPress={() => setMode("filter")} />
            <Tool icon="turn" label="Turn" disabled={working} onPress={() => void run(() => turnPage(scan.id, page.id))} />
            {scan.pages.length > 1 ? <Tool icon="earlier" label="Earlier" disabled={working || index === 0} onPress={() => shift(-1)} /> : null}
            {scan.pages.length > 1 ? <Tool icon="later" label="Later" disabled={working || index === scan.pages.length - 1} onPress={() => shift(1)} /> : null}
            {scan.pages.length > 1 ? <Tool icon="trash" label="Delete" disabled={working} onPress={askDelete} /> : null}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  off: { opacity: 0.35 },
  center: { textAlign: "center" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", padding: GAP },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: "#00000080", alignItems: "center", justifyContent: "center" },
  panel: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, paddingHorizontal: GAP, gap: 12 },
  pair: { flexDirection: "row", gap: 10 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: { flexGrow: 1, flexBasis: "45%" },
  tools: { flexGrow: 1, justifyContent: "space-around", gap: 4 },
  tool: { minWidth: 76, minHeight: TOUCH + 16, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 4 },
});
