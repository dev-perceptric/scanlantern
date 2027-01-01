import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CodeCard } from "@/components/CodeCard";
import { confirmDelete, problem } from "@/components/dialogs";
import { Field } from "@/components/Field";
import { BarIcon } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Screen } from "@/components/Screen";
import { Button, Empty, Icon, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { hasCamera } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { useTheme } from "@/lib/theme";
import type { Kind } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const MAX_TITLE = 60;
const KIND_TEXT: Readonly<Record<Exclude<Kind, "code">, readonly [string, string]>> = {
  document: ["Document", "One PDF page for each scan."],
  id: ["ID or passport", "Front and back on one sheet, at real size."],
};

export default function ScanScreen(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const { add, change, remove, busy } = useLibrary();
  const { colors } = useTheme();
  const adding = useTask("That page didn't work");
  const [title, setTitle] = useState<string | null>(null);

  if (!scan) return <Screen><Empty icon="document" title="This scan is gone">It was deleted from this iPhone.</Empty></Screen>;

  const saveTitle = (): void => {
    const next = title?.trim();
    setTitle(null);
    if (next && next !== scan.title) void change(scan.id, { title: next }).catch((error: unknown) => problem("The name didn't save", error));
  };
  const askDelete = (): void =>
    confirmDelete("Delete this scan?", "It's removed from this iPhone for good.", () => {
      router.back();
      void remove(scan.id).catch((error: unknown) => problem("The scan wasn't deleted", error));
    });

  return (
    <>
      <Stack.Screen options={{ headerRight: scan.pages.length ? () => <BarIcon icon="share" label="Share" onPress={() => router.push(`/scan/${scan.id}/share`)} /> : undefined }} />
      <Screen>
        <Field label="Name" value={title ?? scan.title} onChangeText={setTitle} onBlur={saveTitle} onSubmitEditing={saveTitle} maxLength={MAX_TITLE} returnKeyType="done" />

        {scan.codes.map((code) => <CodeCard key={code.value} code={code} />)}

        {scan.pages.length ? (
          <View style={styles.pages}>
            {scan.pages.map((page, index) => (
              <Pressable key={page.id} accessibilityRole="button" accessibilityLabel={`Edit page ${index + 1} of ${scan.pages.length}`} onPress={() => router.push({ pathname: "/scan/[id]/page", params: { id: scan.id, page: page.id } })} style={({ pressed }) => [styles.page, pressed && styles.pressed]}>
                <PagePicture page={page} label={`Page ${index + 1}`} width="100%" />
                <Txt kind="label" style={styles.center}>{`Page ${index + 1}`}</Txt>
              </Pressable>
            ))}
          </View>
        ) : null}

        {scan.pages.length ? (
          <>
            <Button title="Share" icon="share" onPress={() => router.push(`/scan/${scan.id}/share`)} />
            <Button title={busy ?? (scan.kind === "id" && scan.pages.length === 1 ? "Add the back" : "Add a page")} look="plain" icon="camera" busy={adding.working} onPress={() => void adding.run(async () => void (await add(hasCamera() ? "camera" : "photos", scan.id)))} />
            <Button title="See the text" look="plain" icon="text" onPress={() => router.push(`/scan/${scan.id}/text`)} />
            {scan.kind === "id" && scan.pages.every((page) => !page.marks.length) ? <Notice icon="mark">{"Sending this to someone? Tap a page to black out numbers they don't need."}</Notice> : null}
            <SectionTitle>Save as</SectionTitle>
            <Rows
              items={["document", "id"] as const}
              keyOf={(kind) => kind}
              render={(kind) => (
                <Row chevron={false} label={KIND_TEXT[kind].join(". ")} selected={scan.kind === kind} onPress={() => void change(scan.id, { kind }).catch((error: unknown) => problem("That didn't save", error))} right={scan.kind === kind ? <Icon name="check" color={colors.lampInk} /> : null}>
                  <Txt kind="strong">{KIND_TEXT[kind][0]}</Txt>
                  <Txt kind="small">{KIND_TEXT[kind][1]}</Txt>
                </Row>
              )}
            />
          </>
        ) : null}
        <Button title="Delete scan" look="danger" icon="trash" onPress={askDelete} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({ center: { textAlign: "center" }, pressed: { opacity: 0.7 }, pages: { flexDirection: "row", flexWrap: "wrap", gap: 16 }, page: { flexGrow: 1, flexBasis: "44%", maxWidth: 420, gap: 6 } });
