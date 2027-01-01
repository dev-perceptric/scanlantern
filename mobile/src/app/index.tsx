import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Field } from "@/components/Field";
import { BarIcon } from "@/components/header";
import { Lantern } from "@/components/Lantern";
import { PagePicture } from "@/components/PagePicture";
import { Rule, Tray } from "@/components/Paper";
import { Button, Card, EDGE, Empty, Icon, Notice, RoundButton, Row, Skeleton, Txt } from "@/components/ui";
import { Welcome } from "@/components/Welcome";
import { hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { byMonth } from "@/lib/receipt-list";
import { matches } from "@/lib/search";
import { useTheme } from "@/lib/theme";
import { detailOf, monthName, shortDetailOf, sumsText } from "@/lib/title";
import type { Scan } from "@/lib/types";
import { useAdd } from "@/lib/use-scan";

const TRAY_HEIGHT = 190;
const SHEET_HEIGHT = 150;
const SHEET_SHARE = 0.72;
/** Above this text size, one scan gets the whole width. */
const BIG_TEXT = 1.5;

function ScanTile({ scan, width }: { readonly scan: Scan; readonly width: number }): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  // IDs show an icon here, so nobody reads one over your shoulder.
  const page = scan.kind === "id" || scan.kind === "code" ? undefined : scan.pages[0];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${scan.title}. ${detailOf(scan)}`} onPress={() => router.push(`/scan/${scan.id}`)} style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <Tray style={styles.tray} tint={colors.kind[scan.kind]}>
        {page ? (
          <PagePicture page={page} label="" width={Math.min(width * SHEET_SHARE, (SHEET_HEIGHT * page.width) / page.height)} />
        ) : (
          <View style={[styles.square, { backgroundColor: colors.card }]}>
            <Icon name={scan.kind} size={28} color={colors.kindInk[scan.kind]} />
          </View>
        )}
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

export default function Library(): ReactNode {
  const { scans, error, busy } = useLibrary();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const add = useAdd();
  const [search, setSearch] = useState("");
  const shown = (scans ?? []).filter((scan) => matches(scan, search));
  const camera = hasCamera();
  const columns = fontScale > BIG_TEXT ? 1 : 2;
  const tileWidth = (width - EDGE * 2 - styles.pair.gap * (columns - 1)) / columns;

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground, paddingTop: insets.top }]}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Lantern size={26} />
          <Txt style={styles.name} maxFontSizeMultiplier={1.4}>ScanLantern</Txt>
        </View>
        <BarIcon icon="settings" label="Settings" onPress={() => router.push("/settings")} />
      </View>
      <Rule inset={EDGE} />
      <FlatList
        key={columns}
        numColumns={columns}
        data={shown}
        keyExtractor={(scan) => scan.id}
        renderItem={({ item }) => <ScanTile scan={item} width={tileWidth} />}
        columnWrapperStyle={columns > 1 ? styles.pair : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          scans?.length ? (
            <View style={styles.head}>
              <Txt kind="display">Your scans</Txt>
              <Field label="Search" hideLabel placeholder="Search names and text" value={search} onChangeText={setSearch} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" style={styles.search} />
              {search ? null : <ReceiptsRow scans={scans} />}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          error ? <Notice icon="warn" tone="warn">{error}</Notice>
          : scans === null ? <Skeleton />
          : search ? <Empty icon="search" title="Nothing matches">Try a shorter word, or one from the page itself.</Empty>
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
  bar: { minHeight: 76, paddingHorizontal: EDGE, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  busy: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
});
