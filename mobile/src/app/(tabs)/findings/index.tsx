import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { FindingRow } from "@/components/rows";
import { Notices } from "@/components/Screen";
import { Button, Card, Empty, GAP, Icon, Skeleton, TOUCH, Txt } from "@/components/ui";
import { SEVERITY_LABEL, STATUS_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { useFindings } from "@/lib/use-findings";

function FilterChip({ text, active }: { readonly text: string; readonly active: boolean }): ReactNode {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Filter: ${text}`} onPress={() => router.push("/filters")} style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? colors.pressed : colors.card, borderColor: active ? colors.lampInk : colors.lineStrong }]}>
      <Txt kind="label" shade={active ? "title" : "text"} numberOfLines={1} style={styles.chipText}>{text}</Txt>
      <Icon name="down" size={10} color={colors.label} />
    </Pressable>
  );
}

export default function FindingsScreen(): ReactNode {
  const { filters, setFilters } = useSession();
  const { colors } = useTheme();
  const { rows, at, error, refreshing, refresh, loadingMore, more } = useFindings();
  const narrowed = filters.severity !== null || filters.target !== null;

  const empty = error ? (
    <Empty icon="medium" title="This didn't load" action={<Button title="Try again" look="plain" onPress={() => void refresh()} />}>{error}</Empty>
  ) : rows === null ? (
    <Skeleton rows={6} />
  ) : narrowed ? (
    <Empty icon="info" title="Nothing matches" action={<Button title="Clear filters" look="plain" onPress={() => setFilters({ severity: null, target: null })} />}>Try a different severity or target.</Empty>
  ) : filters.status === "open" ? (
    <Empty icon="done" title="No open problems found">New findings show up here after each scan.</Empty>
  ) : (
    <Empty icon="info" title={`Nothing marked ${STATUS_LABEL[filters.status].toLowerCase()}`}>Findings with this status show up here.</Empty>
  );

  return (
    <FlatList
      data={rows ?? []}
      keyExtractor={(finding) => finding.id}
      renderItem={({ item }) => <Card style={styles.item}><FindingRow finding={item} /></Card>}
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.label} />}
      onEndReached={more}
      onEndReachedThreshold={0.6}
      ListHeaderComponent={
        <View style={styles.head}>
          <Notices at={at} error={rows ? error : null} />
          <View style={styles.chips}>
            <FilterChip text={STATUS_LABEL[filters.status]} active={filters.status !== "open"} />
            <FilterChip text={filters.severity ? SEVERITY_LABEL[filters.severity] : "Any severity"} active={filters.severity !== null} />
            <FilterChip text={filters.target?.host ?? "All targets"} active={filters.target !== null} />
          </View>
        </View>
      }
      ListEmptyComponent={empty}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.label} style={styles.more} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: GAP, paddingBottom: 40 },
  head: { gap: GAP, paddingBottom: GAP },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: TOUCH, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: TOUCH / 2, borderWidth: 1 },
  chipText: { flexShrink: 1 },
  item: { marginBottom: 10 },
  more: { padding: 20 },
});
