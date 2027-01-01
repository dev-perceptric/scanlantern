import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { CodeCard } from "@/components/CodeCard";
import { ContactCard } from "@/components/ContactCard";
import { confirmDelete, DELETE_TEXT, problem } from "@/components/dialogs";
import { BarIcon } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Tray } from "@/components/Paper";
import { IdFields } from "@/components/IdFields";
import { ReceiptFields } from "@/components/ReceiptFields";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Notice, Icon, RADIUS, Row, Rows, Tag, Txt } from "@/components/ui";
import { hasCamera } from "@/lib/disk";
import { useFolderLocks } from "@/lib/folder-locks";
import { useLibrary } from "@/lib/library";
import { useTheme } from "@/lib/theme";
import { codesOf } from "@/lib/page";
import { detailOf } from "@/lib/title";
import { useScan, useTask } from "@/lib/use-scan";

const MAX_TITLE = 60;
const KINDS = [
  { value: "document", label: "Document", text: "One PDF page for each scan." },
  { value: "id", label: "ID or passport", text: "Front and back on one sheet, at real size." },
  { value: "receipt", label: "Receipt", text: "Adds its total to your receipts list." },
  { value: "card", label: "Business card", text: "Reads the details so you can save a contact." },
] as const;
const SHEET = 300;

export default function ScanScreen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  const scan = useScan();
  const { unlock } = useFolderLocks();
  const router = useRouter();
  const { add, hiddenIn, keepPage, splitPages, change, duplicate, remove, busy } = useLibrary();
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  const adding = useTask("That page didn't work");
  const [title, setTitle] = useState<string | null>(null);

  const folder = hiddenIn(id);
  if (folder) return <Screen><Empty icon="lock" title="This folder is locked" action={<Button title="Open folder" icon="lock" onPress={() => void unlock(folder)} />}>Use Face ID or your passcode to see this scan.</Empty></Screen>;
  if (!scan) return <Screen><Empty icon="document" title="This scan is gone">It was deleted.</Empty></Screen>;

  const saveTitle = (): void => {
    const next = title?.trim();
    setTitle(null);
    if (next && next !== scan.title) void change(scan.id, { title: next }).catch((error: unknown) => problem("The name didn't save", error));
  };
  const askDelete = (): void =>
    confirmDelete("Delete this scan?", DELETE_TEXT, () => {
      router.back();
      void remove(scan.id).catch((error: unknown) => problem("The scan wasn't deleted", error));
    });

  return (
    <>
      <Stack.Screen options={{ headerRight: () => <View style={styles.bar}><BarIcon icon={scan.favorite ? "starred" : "star"} label={scan.favorite ? "Remove from favorites" : "Add to favorites"} onPress={() => void change(scan.id, { favorite: !scan.favorite }).catch((error: unknown) => problem("That didn't save", error))} />{scan.pages.length ? <BarIcon icon="share" label="Share" onPress={() => router.push(`/scan/${scan.id}/share`)} /> : null}</View> }} />
      <Screen>
        <View style={styles.head}>
          <TextInput accessibilityLabel="Name" accessibilityHint="Change the name of this scan" value={title ?? scan.title} onChangeText={setTitle} onBlur={saveTitle} submitBehavior="blurAndSubmit" maxLength={MAX_TITLE} multiline rows={Platform.OS === "web" ? 1 : undefined} returnKeyType="done" keyboardAppearance={dark ? "dark" : "light"} selectionColor={colors.action} style={[styles.name, { color: colors.title }]} />
          <Tag icon={scan.kind}>{detailOf(scan)}</Tag>
        </View>

        {scan.pages.map((page, index) => page.blurry ? (
          <View key={page.id} style={styles.head}>
            <Notice icon="warn" tone="warn">{`${scan.pages.length > 1 ? `Page ${index + 1}` : "This page"} looks blurry, so some words may be wrong or missing. Good light and a steady hand usually fix it.`}</Notice>
            <View style={styles.pair}>
              <Button title="Retake" look="plain" icon="camera" busy={adding.working} onPress={() => void adding.run(async () => void (await add(hasCamera() ? "camera" : "photos", scan.id, page.id)))} style={styles.half} />
              <Button title="Keep it" look="plain" icon="check" disabled={adding.working} onPress={() => void adding.run(() => keepPage(scan.id, page.id))} style={styles.half} />
            </View>
          </View>
        ) : null)}

        {codesOf(scan).map((code) => <CodeCard key={code.value} code={code} />)}

        {scan.kind === "receipt" ? <ReceiptFields scan={scan} /> : null}
        {scan.kind === "id" && scan.pages.length ? <IdFields scan={scan} /> : null}
        {scan.kind === "card" ? <ContactCard scan={scan} /> : null}
        {scan.kind === "card" && scan.pages.length > 1 ? (
          <>
            <Button title="Make a card of each page" look="plain" icon="pages" busy={adding.working} onPress={() => void adding.run(async () => {
              await splitPages(scan.id);
              router.dismissTo("/");
            })} />
            <Txt kind="small">For when you scanned several cards in one go. Each gets its own contact.</Txt>
          </>
        ) : null}

        {scan.pages.length ? (
          <>
            <Tray light={0.35} style={styles.tray}>
              {scan.pages.map((page, index) => (
                <Pressable key={page.id} accessibilityRole="button" accessibilityLabel={`Edit page ${index + 1} of ${scan.pages.length}`} onPress={() => router.push({ pathname: "/scan/[id]/page", params: { id: scan.id, page: page.id } })} style={({ pressed }) => [styles.page, pressed && styles.pressed]}>
                  <PagePicture page={page} label={`Page ${index + 1}`} width={Math.min(scan.pages.length > 1 ? (width - 112) / 2 : width - 104, (SHEET * page.width) / page.height)} />
                  {scan.pages.length > 1 ? <Txt kind="detail" shade="title">{String(index + 1)}</Txt> : null}
                </Pressable>
              ))}
            </Tray>
            <Txt kind="small">{scan.kind === "id" && scan.pages.every((page) => !page.marks.length) ? "Sending this to someone? Tap a page to black out numbers they don't need." : "Tap a page to fill it in, crop it or black something out."}</Txt>
            <Button title="Share" icon="share" onPress={() => router.push(`/scan/${scan.id}/share`)} />
            <View style={styles.pair}>
              <Button title={busy ?? (scan.kind === "id" && scan.pages.length === 1 ? "Add back" : "Add pages")} look="plain" icon="camera" busy={adding.working} onPress={() => (scan.kind === "id" && scan.pages.length === 1 ? void adding.run(async () => void (await add(hasCamera() ? "camera" : "photos", scan.id))) : router.push(`/scan/${scan.id}/add`))} style={styles.half} />
              <Button title="Text" look="plain" icon="text" onPress={() => router.push(`/scan/${scan.id}/text`)} style={styles.half} />
            </View>
            {scan.pages.length > 1 ? <Button title="Arrange pages" look="plain" icon="pages" onPress={() => router.push(`/scan/${scan.id}/arrange`)} /> : null}
            <View style={styles.kind}>
              <Txt kind="heading">Save as</Txt>
              <Rows
                items={KINDS}
                keyOf={({ value }) => value}
                render={({ value, label, text }) => (
                  <Row chevron={false} label={label} hint={text} selected={scan.kind === value} onPress={() => void change(scan.id, { kind: value }).catch((error: unknown) => problem("That didn't save", error))} right={scan.kind === value ? <Icon name="check" color={colors.title} /> : null}>
                    <Txt kind="strong">{label}</Txt>
                    <Txt kind="small">{text}</Txt>
                  </Row>
                )}
              />
            </View>
          </>
        ) : null}
        <Card>
          <Row label={`Folder. ${scan.folder ?? "None"}`} onPress={() => router.push({ pathname: "/folder", params: { ids: scan.id } })} right={<Icon name="folder" size={20} color={colors.accent} />}>
            <Txt kind="strong">Folder</Txt>
            <Txt kind="small">{scan.folder ?? "Not in a folder"}</Txt>
          </Row>
        </Card>
        {scan.pages.length ? <Button title="Duplicate" look="plain" icon="copy" busy={adding.working} onPress={() => void adding.run(async () => router.replace(`/scan/${(await duplicate(scan.id)).id}`))} /> : null}
        <Button title="Delete scan" look="danger" icon="trash" onPress={askDelete} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  bar: { flexDirection: "row" },
  head: { gap: 10 },
  name: { padding: 0, fontFamily: "Commissioner-Medium", fontSize: 33, lineHeight: 39, letterSpacing: -1.5 },
  tray: { borderRadius: RADIUS, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 24, paddingHorizontal: 20, paddingVertical: 32 },
  page: { alignItems: "center", gap: 10 },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  half: { flexGrow: 1, flexBasis: "45%" },
  kind: { gap: 12, paddingTop: 12 },
});
