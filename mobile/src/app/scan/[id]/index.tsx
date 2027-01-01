import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { CodeCard } from "@/components/CodeCard";
import { ContactCard } from "@/components/ContactCard";
import { confirmDelete, problem } from "@/components/dialogs";
import { BarIcon } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Tray } from "@/components/Paper";
import { ReceiptFields } from "@/components/ReceiptFields";
import { Screen } from "@/components/Screen";
import { Button, Empty, Notice, Icon, RADIUS, Row, Rows, Tag, Txt } from "@/components/ui";
import { hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { useSync } from "@/lib/sync-state";
import { useTheme } from "@/lib/theme";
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
  const scan = useScan();
  const router = useRouter();
  const { add, change, remove, busy } = useLibrary();
  const { colors, dark } = useTheme();
  const { deleteText } = useSync();
  const { width } = useWindowDimensions();
  const adding = useTask("That page didn't work");
  const [title, setTitle] = useState<string | null>(null);

  if (!scan) return <Screen><Empty icon="document" title="This scan is gone">It was deleted.</Empty></Screen>;

  const saveTitle = (): void => {
    const next = title?.trim();
    setTitle(null);
    if (next && next !== scan.title) void change(scan.id, { title: next }).catch((error: unknown) => problem("The name didn't save", error));
  };
  const askDelete = (): void =>
    confirmDelete("Delete this scan?", deleteText, () => {
      router.back();
      void remove(scan.id).catch((error: unknown) => problem("The scan wasn't deleted", error));
    });

  return (
    <>
      <Stack.Screen options={{ headerRight: scan.pages.length ? () => <BarIcon icon="share" label="Share" onPress={() => router.push(`/scan/${scan.id}/share`)} /> : undefined }} />
      <Screen>
        <View style={styles.head}>
          <TextInput accessibilityLabel="Name" accessibilityHint="Change the name of this scan" value={title ?? scan.title} onChangeText={setTitle} onBlur={saveTitle} submitBehavior="blurAndSubmit" maxLength={MAX_TITLE} multiline rows={Platform.OS === "web" ? 1 : undefined} returnKeyType="done" keyboardAppearance={dark ? "dark" : "light"} selectionColor={colors.action} style={[styles.name, { color: colors.title }]} />
          <Tag icon={scan.kind}>{detailOf(scan)}</Tag>
        </View>

        {scan.codes.map((code) => <CodeCard key={code.value} code={code} />)}

        {scan.kind === "receipt" ? <ReceiptFields scan={scan} /> : null}
        {scan.kind === "card" ? <ContactCard scan={scan} /> : null}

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
            <Txt kind="small">{scan.kind === "id" && scan.pages.every((page) => !page.marks.length) ? "Sending this to someone? Tap a page to black out numbers they don't need." : "Tap a page to sign it, clean it up or black something out."}</Txt>
            <Button title="Share" icon="share" onPress={() => router.push(`/scan/${scan.id}/share`)} />
            <View style={styles.pair}>
              <Button title={busy ?? (scan.kind === "id" && scan.pages.length === 1 ? "Add back" : "Add pages")} look="plain" icon="camera" busy={adding.working} onPress={() => (scan.kind === "id" && scan.pages.length === 1 ? void adding.run(async () => void (await add(hasCamera() ? "camera" : "photos", scan.id))) : router.push(`/scan/${scan.id}/add`))} style={styles.half} />
              <Button title="Text" look="plain" icon="text" onPress={() => router.push(`/scan/${scan.id}/text`)} style={styles.half} />
            </View>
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
        <Button title="Delete scan" look="danger" icon="trash" onPress={askDelete} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  head: { gap: 10 },
  name: { padding: 0, fontFamily: "Commissioner-Medium", fontSize: 33, lineHeight: 39, letterSpacing: -1.5 },
  tray: { borderRadius: RADIUS, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 24, paddingHorizontal: 20, paddingVertical: 32 },
  page: { alignItems: "center", gap: 10 },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  half: { flexGrow: 1, flexBasis: "45%" },
  kind: { gap: 12, paddingTop: 12 },
});
