import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { Field } from "@/components/Field";
import { BarText } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Tray } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Notice, RADIUS, Row, Segments, Tag, Txt } from "@/components/ui";
import { PLAIN_PDF, shareExcel, sharePdf, sharePicture, shareWord, type PdfLook } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { passwordProblem } from "@/lib/password";
import { findPrivate } from "@/lib/private";
import { pagesIn } from "@/lib/ranges";
import { useTheme } from "@/lib/theme";
import { blocksOn, fileName, hiddenInTitle, tablesIn } from "@/lib/title";
import type { Kind } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const SHEET_WIDTH = 200;
const SHEET_HEIGHT = 170;
const SIZES = [{ value: "full", label: "Best quality" }, { value: "small", label: "Small" }] as const;
const PAPER_NAMES = [{ value: "fit", label: "As scanned" }, { value: "a4", label: "A4" }, { value: "letter", label: "Letter" }] as const;
/** A business card is meant to be shared. */
const PRIVATE_KINDS: readonly Kind[] = ["document", "id", "receipt"];
/** Longer scans would fill the screen with buttons. */
const MAX_PICTURES = 10;

export default function Share(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const { colors } = useTheme();
  const { working, run } = useTask("The file wasn't shared");
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [marked, setMarked] = useState(false);
  const [who, setWho] = useState("");
  const [checked, setChecked] = useState(false);
  const [range, setRange] = useState("");
  const [look, setLook] = useState<PdfLook>(PLAIN_PDF);
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const { nameAgain } = useLibrary();
  const naming = useTask("The name didn't change");
  if (!scan?.pages.length) return <Screen><Empty icon="document" title="Nothing to share">This scan has no pages.</Empty></Screen>;

  const picked = pagesIn(range, scan.pages.length);
  const chosen = (picked ?? []).map((index) => scan.pages[index]);
  const text = chosen.map((page) => blocksOn(scan, page));
  const tables = chosen.flatMap(tablesIn);
  const name = fileName(scan.title);
  const stamp = marked ? `${who.trim() ? `Copy for ${who.trim()} only` : "Copy"}, ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : null;
  const hides = chosen.some(({ marks }) => marks.length);
  const found = PRIVATE_KINDS.includes(scan.kind) ? findPrivate(scan.pages, scan.kind === "id").length : 0;
  const wrong = locked ? passwordProblem(password) : null;
  const share = (): void => {
    setTried(true);
    if (wrong) return;
    void run(async () => {
      setChecked(false);
      await sharePdf({ name, title: scan.title, cards: scan.kind === "id", password: locked ? password : null, pages: chosen, stamp, look, report: null });
      setChecked(true);
    });
  };

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Close" onPress={() => router.back()} /> }} />
      <Screen>
        <Tray light={0.5} style={styles.tray}>
          <PagePicture page={scan.pages[0]} label="The first page" width={Math.min(SHEET_WIDTH, (SHEET_HEIGHT * scan.pages[0].width) / scan.pages[0].height)} />
          <View><Tag icon={locked ? "lock" : "document"} lit={locked}>{`${name}.pdf`}</Tag></View>
        </Tray>
        {hiddenInTitle(scan) ? (
          <>
            <Notice icon="warn" tone="warn">{"The name of this scan has a word you blacked out. It becomes the name of the file, so people would see it."}</Notice>
            <Button title="Use a safe name" look="plain" icon="check" busy={naming.working} onPress={() => void naming.run(() => nameAgain(scan.id))} />
          </>
        ) : null}
        {found ? (
          <>
            <Notice icon="mark">{found === 1 ? "We spotted a detail that looks private." : `We spotted ${found} details that look private.`}</Notice>
            <Button title="Review private details" look="plain" icon="search" onPress={() => router.push(`/scan/${scan.id}/private`)} />
          </>
        ) : null}
        <Card>
          <Row right={<Switch accessibilityLabel="Mark as a copy" value={marked} onValueChange={setMarked} trackColor={{ true: colors.toggle }} />}>
            <Txt kind="strong">Mark as a copy</Txt>
            <Txt kind="small">Writes who it's for across each page, so a copy of your ID is hard to use anywhere else.</Txt>
          </Row>
        </Card>
        {marked ? (
          <>
            <Field label="Who is it for?" value={who} onChangeText={setWho} maxLength={40} autoCorrect={false} />
            <Txt kind="small">{`Each page will say "${stamp}".`}</Txt>
          </>
        ) : null}
        <Card>
          <Row right={<Switch accessibilityLabel="Ask for a password" value={locked} onValueChange={setLocked} trackColor={{ true: colors.toggle }} />}>
            <Txt kind="strong">Ask for a password</Txt>
            <Txt kind="small">People need it to open the PDF.</Txt>
          </Row>
        </Card>
        {locked ? (
          <>
            <Field label="Password" value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false} spellCheck={false} textContentType="none" autoComplete="off" />
            {tried && wrong ? <Notice icon="warn" tone="warn">{wrong}</Notice> : <Txt kind="small">{"Send it in a separate message. We can't recover it if it's lost, but your scan here stays open to you."}</Txt>}
          </>
        ) : null}
        {more ? (
          <>
            {scan.pages.length > 1 ? (
              <>
                <Field label="Pages" value={range} onChangeText={setRange} placeholder={`All ${scan.pages.length}, or some like 1-3, 5`} autoCorrect={false} keyboardType="numbers-and-punctuation" />
                {picked ? null : <Notice icon="warn" tone="warn">{`This scan has pages 1 to ${scan.pages.length}. Try it like 1-3, 5.`}</Notice>}
              </>
            ) : null}
            <Txt kind="label">File size</Txt>
            <Segments options={SIZES} value={look.small ? "small" : "full"} onChange={(size) => setLook({ ...look, small: size === "small" })} />
            {scan.kind === "id" ? null : (
              <>
                <Txt kind="label">Paper</Txt>
                <Segments options={PAPER_NAMES} value={look.paper} onChange={(paper) => setLook({ ...look, paper })} />
                <Card>
                  <Row right={<Switch accessibilityLabel="Page numbers" value={look.numbers} onValueChange={(numbers) => setLook({ ...look, numbers })} trackColor={{ true: colors.toggle }} />}>
                    <Txt kind="strong">Page numbers</Txt>
                    <Txt kind="small">At the bottom of each page, such as 1 / 3.</Txt>
                  </Row>
                </Card>
              </>
            )}
          </>
        ) : <Button title="More PDF options" look="text" icon="filter" onPress={() => setMore(true)} />}
        <Button title="Share PDF" icon="share" busy={working} disabled={!picked} onPress={share} />
        {hides ? <Txt kind="small">{checked ? "We checked the file before sharing it. Nothing under your black boxes could be read." : "Before it's shared, we'll open the file and check that nothing under your black boxes can be read."}</Txt> : null}
        {locked || marked || !text.flat().length ? null : (
          <>
            <Button title="Share as Word" look="plain" icon="text" disabled={working} onPress={() => void run(() => shareWord(name, text))} />
            <Txt kind="small">Word gets the text and simple tables, ready to edit. Pictures stay in the PDF.</Txt>
            {tables.length ? <Button title={tables.length === 1 ? "Share the table as Excel" : `Share ${tables.length} tables as Excel`} look="plain" icon="table" disabled={working} onPress={() => void run(() => shareExcel(name, tables.map(({ rows }) => rows)))} /> : null}
          </>
        )}
        {locked || scan.pages.length > MAX_PICTURES ? null : scan.pages.map((page, index) => <Button key={page.id} title={scan.pages.length > 1 ? `Share page ${index + 1} as a picture` : "Share as a picture"} look="plain" icon="photos" disabled={working} onPress={() => void run(() => sharePicture(scan.pages.length > 1 ? `${name}, page ${index + 1}` : name, page, stamp))} />)}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({ tray: { borderRadius: RADIUS, alignItems: "center", gap: 20, paddingHorizontal: 20, paddingVertical: 28 } });
