// Deleted scans and pages, and the other version of a page that two iPhones changed at the same time.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { confirmDelete } from "@/components/dialogs";
import { PagePicture } from "@/components/PagePicture";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Icon, Notice, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { useSync } from "@/lib/sync-state";
import { useTheme } from "@/lib/theme";
import type { Kind, Page } from "@/lib/types";
import { useTask } from "@/lib/use-scan";
import { daysLeft, KEEP_DAYS } from "@/lib/versions";

interface Item {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly kind: Kind;
  readonly page: Page | undefined;
  readonly deletedAt: number;
  readonly restore: () => Promise<void>;
  readonly erase: () => Promise<void>;
}

const THUMB = 52;
const leftText = (deletedAt: number): string => {
  const days = daysLeft(deletedAt, Date.now());
  return days === 1 ? "1 day left" : `${days} days left`;
};

export default function Trash(): ReactNode {
  const { scans, deleted, restore, restorePage, erase, erasePage } = useLibrary();
  const { eraseText } = useSync();
  const { colors } = useTheme();
  const { working, run } = useTask("That didn't work");

  const items: readonly Item[] = [
    ...deleted.map((scan) => ({ id: scan.id, title: scan.title, text: scan.pages.length === 1 ? "1 page" : scan.pages.length ? `${scan.pages.length} pages` : "Code", kind: scan.kind, page: scan.pages[0], deletedAt: scan.deletedAt ?? 0, restore: () => restore(scan.id), erase: () => erase(scan.id) })),
    ...(scans ?? []).flatMap((scan) =>
      scan.deletedPages.map((page) => ({ id: `${scan.id} ${page.id}`, title: page.version ? "Other version of a page" : "Deleted page", text: `From ${scan.title}`, kind: scan.kind, page, deletedAt: page.deletedAt, restore: () => restorePage(scan.id, page.id), erase: () => erasePage(scan.id, page.id) })),
    ),
  ].sort((a, b) => b.deletedAt - a.deletedAt);

  if (!items.length) return <Screen><Empty icon="trash" title="Nothing here">{`Scans and pages you delete wait here for ${KEEP_DAYS} days, in case you want them back.`}</Empty></Screen>;
  const eraseAll = async (): Promise<void> => {
    for (const item of items) await item.erase();
  };
  return (
    <Screen>
      <Txt kind="small">{`Each one is deleted for good ${KEEP_DAYS} days after you delete it. Until then, it still holds whatever was under its black boxes.`}</Txt>
      {items.some(({ title }) => title.startsWith("Other")) ? <Notice>{"When the same page is changed on two iPhones, we keep one on the scan and the other here."}</Notice> : null}
      {items.map((item) => (
        <Card key={item.id} style={styles.card}>
          <View style={styles.top}>
            {/* IDs show an icon here, so nobody reads one over your shoulder. */}
            {item.page && item.kind !== "id" ? <PagePicture page={item.page} label="" width={THUMB} /> : <View style={[styles.square, { backgroundColor: colors.kind[item.kind] }]}><Icon name={item.kind} size={22} color={colors.kindInk[item.kind]} /></View>}
            <View style={styles.fill}>
              <Txt kind="strong" numberOfLines={2}>{item.title}</Txt>
              <Txt kind="small">{item.text}</Txt>
              <Txt kind="small">{leftText(item.deletedAt)}</Txt>
            </View>
          </View>
          <View style={styles.pair}>
            <Button title="Bring back" icon="undo" look="plain" disabled={working} onPress={() => void run(item.restore)} style={styles.half} />
            <Button title="Delete now" look="danger" disabled={working} onPress={() => confirmDelete("Delete this for good?", eraseText, () => void run(item.erase))} style={styles.half} />
          </View>
        </Card>
      ))}
      {items.length > 1 ? <Button title="Delete all now" icon="trash" look="danger" disabled={working} onPress={() => confirmDelete("Delete everything here for good?", eraseText.replace(/^It's/, "These are"), () => void run(eraseAll))} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { padding: 16, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 14 },
  square: { width: THUMB, height: THUMB, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  half: { flexGrow: 1, flexBasis: "45%" },
});
