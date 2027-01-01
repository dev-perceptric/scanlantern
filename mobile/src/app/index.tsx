import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Field } from "@/components/Field";
import { confirmDelete, DELETE_TEXT } from "@/components/dialogs";
import { BarIcon, BarText } from "@/components/header";
import { Lantern } from "@/components/Lantern";
import { PagePicture } from "@/components/PagePicture";
import { Rule, Tray } from "@/components/Paper";
import { Button, Card, EDGE, Empty, Icon, Notice, RoundButton, Row, Skeleton, Txt } from "@/components/ui";
import { Tool } from "@/components/Tool";
import { Welcome } from "@/components/Welcome";
import { hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { byMonth } from "@/lib/receipt-list";
import { findScans } from "@/lib/search";
import { arranged, EVERYTHING, foldersOf, isFiltered } from "@/lib/shelf";
import { setView, useView } from "@/lib/shelf-state";
import { useTheme } from "@/lib/theme";
import { detailOf, monthName, shortDetailOf, sumsText } from "@/lib/title";
import type { Scan } from "@/lib/types";
import { useAdd, useTask } from "@/lib/use-scan";

const TRAY_HEIGHT = 190;
const SHEET_HEIGHT = 150;
const SHEET_SHARE = 0.72;
/** Above this text size, one scan gets the whole width. */
const BIG_TEXT = 1.5;

interface TileProps {
  readonly scan: Scan;
  readonly width: number;
  /** Null while nothing is being picked. */
  readonly picked: boolean | null;
  readonly onPick: () => void;
}

function ScanTile({ scan, width, picked, onPick }: TileProps): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  // IDs show an icon here, so nobody reads one over your shoulder.
  const page = scan.kind === "id" || scan.kind === "code" ? undefined : scan.pages[0];
  return (
    <Pressable accessibilityRole={picked === null ? "button" : "checkbox"} accessibilityLabel={`${scan.title}. ${detailOf(scan)}${scan.favorite ? ". Favorite" : ""}`} accessibilityState={{ checked: picked ?? undefined }} onLongPress={onPick} onPress={picked === null ? () => router.push(`/scan/${scan.id}`) : onPick} style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <Tray style={styles.tray} tint={colors.kind[scan.kind]}>
        {page ? (
          <PagePicture page={page} label="" width={Math.min(width * SHEET_SHARE, (SHEET_HEIGHT * page.width) / page.height)} />
        ) : (
          <View style={[styles.square, { backgroundColor: colors.card }]}>
            <Icon name={scan.kind} size={28} color={colors.kindInk[scan.kind]} />
          </View>
        )}
        {picked === null ? null : <View style={[styles.corner, { backgroundColor: picked ? colors.action : colors.card }]}><Icon name={picked ? "check" : "circle"} size={18} color={picked ? colors.onAction : colors.text} /></View>}
        {picked === null && scan.favorite ? <View style={[styles.corner, { backgroundColor: colors.lamp }]}><Icon name="starred" size={15} color={colors.onLamp} /></View> : null}
      </Tray>
      <View style={styles.caption}>
        <Txt kind="strong" numberOfLines={2}>{scan.title}</Txt>
        <Txt kind="detail">{shortDetailOf(scan)}</Txt>
      </View>
    </Pressable>
  );
}

/** Opens the receipts list, and shows what the latest month adds up to. */
function ReceiptsRow({ scans }: { readonly scans: readonly Scan[] }): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  const latest = byMonth(scans.filter(({ kind }) => kind === "receipt")).at(0);
  if (!latest) return null;
  const text = [sumsText(latest.scans), monthName(latest.month)].filter(Boolean).join(" in ");
  return (
    <Card>
      <Row label={`Receipts. ${text}`} onPress={() => router.push("/receipts")} right={<Icon name="receipt" size={22} color={colors.kindInk.receipt} />}>
        <Txt kind="strong">Receipts</Txt>
        <Txt kind="small">{text}</Txt>
      </Row>
    </Card>
  );
}

/** Quick ways to show fewer scans. */
function Chips({ scans }: { readonly scans: readonly Scan[] }): ReactNode {
  const view = useView();
  const { colors } = useTheme();
  const folders = foldersOf(scans);
  const some = scans.some(({ favorite }) => favorite) || view.favorites;
  if (!folders.length && !some && view.kind === null) return null;
  const chips = [
    { label: "All", on: !isFiltered(view), pick: () => setView({ ...EVERYTHING, sort: view.sort }) },
    ...(some ? [{ label: "Favorites", on: view.favorites, pick: () => setView({ favorites: !view.favorites }) }] : []),
    ...folders.map((folder) => ({ label: folder, on: view.folder === folder, pick: () => setView({ folder: view.folder === folder ? null : folder }) })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
      {chips.map(({ label, on, pick }) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={`Show ${label}`} accessibilityState={{ selected: on }} onPress={pick} style={[styles.chip, { backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.lineStrong }]}>
          <Txt kind="label" shade={on ? "onAction" : "title"}>{label}</Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** What can be done with several scans at once. */
function PickedTools({ scans, onDone }: { readonly scans: readonly Scan[]; readonly onDone: () => void }): ReactNode {
  const router = useRouter();
  const { change, merge, remove } = useLibrary();
  const { working, run } = useTask("That didn't work");
  const favorite = !scans.every((scan) => scan.favorite);
  const off = working || !scans.length;
  const each = (task: (scan: Scan) => Promise<void>): Promise<void> => run(async () => {
    for (const scan of scans) await task(scan);
    onDone();
  });
  const combine = (): Promise<void> => run(async () => {
    const made = await merge(scans.map(({ id }) => id));
    onDone();
    router.push(`/scan/${made.id}`);
  });
  return (
    <>
      <Tool icon="star" label={favorite ? "Favorite" : "Unfavorite"} disabled={off} onPress={() => void each((scan) => change(scan.id, { favorite }))} />
      <Tool icon="folder" label="Folder" disabled={off} onPress={() => { router.push({ pathname: "/folder", params: { ids: scans.map(({ id }) => id).join() } }); onDone(); }} />
      <Tool icon="pages" label="Combine" disabled={off || scans.length < 2 || scans.some(({ pages }) => !pages.length)} onPress={() => void combine()} />
      <Tool icon="trash" label="Delete" disabled={off} onPress={() => confirmDelete(scans.length === 1 ? "Delete this scan?" : `Delete ${scans.length} scans?`, DELETE_TEXT, () => void each((scan) => remove(scan.id)))} />
    </>
  );
}

export default function Library(): ReactNode {
  const { scans, error, busy } = useLibrary();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const add = useAdd();
  const [search, setSearch] = useState("");
  const view = useView();
  const [picking, setPicking] = useState<readonly string[] | null>(null);
  const shown = findScans(arranged(scans ?? [], view), search);
  const pick = (id: string): void => setPicking((now) => (now?.includes(id) ? now.filter((other) => other !== id) : [...(now ?? []), id]));
  // In the order they were tapped, since that's the order they're combined in.
  const chosen = (picking ?? []).flatMap((id) => scans?.find((scan) => scan.id === id) ?? []);
  const camera = hasCamera();
  const columns = fontScale > BIG_TEXT ? 1 : 2;
  const tileWidth = (width - EDGE * 2 - styles.pair.gap * (columns - 1)) / columns;

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground, paddingTop: insets.top }]}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Lantern size={26} />
          <Txt style={styles.name} maxFontSizeMultiplier={1.4}>{picking ? `${picking.length} picked` : "ScanLantern"}</Txt>
        </View>
        {picking ? <BarText title="Done" strong onPress={() => setPicking(null)} /> : (
          <View style={styles.brand}>
            {scans?.length ? <BarIcon icon="select" label="Pick scans" onPress={() => setPicking([])} /> : null}
            <BarIcon icon="settings" label="Settings" onPress={() => router.push("/settings")} />
          </View>
        )}
      </View>
      <Rule inset={EDGE} />
      <FlatList
        key={columns}
        numColumns={columns}
        data={shown}
        keyExtractor={(scan) => scan.id}
        renderItem={({ item }) => <ScanTile scan={item} width={tileWidth} picked={picking ? picking.includes(item.id) : null} onPick={() => pick(item.id)} />}
        columnWrapperStyle={columns > 1 ? styles.pair : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          scans?.length ? (
            <View style={styles.head}>
              <View style={styles.title}>
                <Txt kind="display" style={styles.fill}>{view.folder ?? "Your scans"}</Txt>
                <BarIcon icon="sort" label="Sort and filter" onPress={() => router.push("/sort")} />
              </View>
              <Field label="Search" hideLabel placeholder="Search names and text" value={search} onChangeText={setSearch} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" style={styles.search} />
              <Chips scans={scans} />
              {search || picking || isFiltered(view) ? null : <ReceiptsRow scans={scans} />}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          error ? <Notice icon="warn" tone="warn">{error}</Notice>
          : scans === null ? <Skeleton />
          : search ? <Empty icon="search" title="Nothing matches">Try a shorter word, or one from the page itself.</Empty>
          : isFiltered(view) && scans.length ? <Empty icon="folder" title="Nothing here" action={<Button title="Show all scans" look="plain" onPress={() => setView({ ...EVERYTHING, sort: view.sort })} />}>No scan fits what you picked.</Empty>
          : <Welcome />
        }
      />
      <Rule inset={EDGE} />
      <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
        {busy ? (
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel={busy} style={styles.busy}>
            <ActivityIndicator color={colors.title} />
            <Txt kind="strong">{busy}</Txt>
          </View>
        ) : picking ? (
          <View style={styles.picked}><PickedTools scans={chosen} onDone={() => setPicking(null)} /></View>
        ) : (
          <>
            <Button title={camera ? "Scan" : "Pick photos"} icon={camera ? "camera" : "photos"} onPress={() => void add(camera ? "camera" : "photos")} style={styles.fill} />
            {camera ? <RoundButton icon="photos" label="Photos" onPress={() => void add("photos")} /> : null}
            <RoundButton icon="files" label="Files" onPress={() => void add("files")} />
            <RoundButton icon="code" label="QR code" onPress={() => router.push("/codes")} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  top: { minHeight: 56, paddingLeft: EDGE, paddingRight: EDGE - 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontFamily: "Commissioner-Medium", fontSize: 19, letterSpacing: -0.6 },
  content: { paddingHorizontal: EDGE, paddingBottom: 32, gap: 26 },
  head: { paddingTop: 28, gap: 18 },
  search: { borderRadius: 99, paddingHorizontal: 20 },
  pair: { gap: 14 },
  tray: { height: TRAY_HEIGHT, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  square: { width: 64, height: 64, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  caption: { paddingTop: 10, gap: 3 },
  corner: { position: "absolute", top: 10, right: 10, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  title: { flexDirection: "row", alignItems: "center", marginRight: -10 },
  chipRow: { marginHorizontal: -EDGE },
  chips: { paddingHorizontal: EDGE, gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, justifyContent: "center" },
  picked: { flex: 1, flexDirection: "row", justifyContent: "space-around" },
  bar: { minHeight: 76, paddingHorizontal: EDGE, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  busy: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
});
