import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Image, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Field } from "@/components/Field";
import { BarIcon } from "@/components/header";
import { Lantern } from "@/components/Lantern";
import { Button, Card, Empty, GAP, Icon, Notice, Row, Skeleton, Txt } from "@/components/ui";
import { fileUri, hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { matches } from "@/lib/search";
import { useTheme } from "@/lib/theme";
import type { Scan } from "@/lib/types";
import { useAdd } from "@/lib/use-scan";

const KIND_LABEL = { document: "Document", id: "ID", code: "Code" } as const;

const detail = (scan: Scan): string => {
  const day = new Date(scan.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const pages = scan.pages.length > 1 ? `, ${scan.pages.length} pages` : "";
  return `${KIND_LABEL[scan.kind]}${pages} · ${day}`;
};

function ScanRow({ scan }: { readonly scan: Scan }): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  // IDs show an icon here, so nobody reads one over your shoulder.
  const picture = scan.kind === "document" ? scan.pages[0]?.picture : undefined;
  return (
    <Card style={styles.item}>
      <Row label={`${scan.title}. ${detail(scan)}`} onPress={() => router.push(`/scan/${scan.id}`)}>
        <View style={styles.line}>
          <View style={[styles.thumb, { backgroundColor: colors.shade, borderColor: colors.lineStrong }]}>
            {picture ? <Image source={{ uri: fileUri(picture) }} style={styles.picture} resizeMode="cover" /> : <Icon name={scan.kind} size={24} color={colors.lampInk} />}
          </View>
          <View style={styles.fill}>
            <Txt kind="strong" numberOfLines={2}>{scan.title}</Txt>
            <Txt kind="small">{detail(scan)}</Txt>
          </View>
        </View>
      </Row>
    </Card>
  );
}

export default function Library(): ReactNode {
  const { scans, error, busy } = useLibrary();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const add = useAdd();
  const [search, setSearch] = useState("");
  const shown = (scans ?? []).filter((scan) => matches(scan, search));
  const camera = hasCamera();

  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <Stack.Screen options={{ headerRight: () => <BarIcon icon="settings" label="Settings" onPress={() => router.push("/settings")} /> }} />
      <FlatList
        data={shown}
        keyExtractor={(scan) => scan.id}
        renderItem={({ item }) => <ScanRow scan={item} />}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ListHeaderComponent={scans?.length ? <View style={styles.search}><Field label="Search" hideLabel placeholder="Search names and text" value={search} onChangeText={setSearch} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" /></View> : undefined}
        ListEmptyComponent={
          error ? <Notice icon="medium" tone="medium">{error}</Notice>
          : scans === null ? <Skeleton />
          : search ? <Empty icon="search" title="Nothing matches">Try a shorter word, or one from the page itself.</Empty>
          : (
            <View style={styles.welcome}>
              <Lantern size={72} />
              <Txt kind="title" style={styles.center}>Scan your first page</Txt>
              <Txt style={styles.center}>{"Point the camera at a document, an ID or a code. We'll work out what it is and tidy it up. Your scans stay on this iPhone."}</Txt>
            </View>
          )
        }
      />
      <View style={[styles.bar, { paddingBottom: insets.bottom + 12, backgroundColor: colors.ground, borderColor: colors.line }]}>
        {busy ? (
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel={busy} style={styles.busy}>
            <ActivityIndicator color={colors.lampInk} />
            <Txt kind="strong">{busy}</Txt>
          </View>
        ) : (
          <>
            <Button title={camera ? "Scan" : "Pick photos"} icon={camera ? "camera" : "photos"} onPress={() => void add(camera ? "camera" : "photos")} />
            <View style={styles.more}>
              {camera ? <Button title="Photos" look="plain" icon="photos" onPress={() => void add("photos")} style={styles.fill} /> : null}
              <Button title="QR code" look="plain" icon="code" onPress={() => router.push("/codes")} style={styles.fill} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  content: { padding: GAP, paddingBottom: 32 },
  search: { paddingBottom: GAP },
  item: { marginBottom: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 14 },
  thumb: { width: 52, height: 66, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  picture: { width: "100%", height: "100%" },
  welcome: { alignItems: "center", gap: 14, paddingTop: 48, paddingHorizontal: 12 },
  bar: { padding: GAP, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  more: { flexDirection: "row", gap: 10 },
  busy: { minHeight: 110, alignItems: "center", justifyContent: "center", gap: 12 },
});
