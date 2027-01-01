import * as Clipboard from "expo-clipboard";
import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { problem } from "@/components/dialogs";
import { Field } from "@/components/Field";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, SectionTitle, Txt } from "@/components/ui";
import { helperState } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { shareableWords, textOf } from "@/lib/page";
import { retypeLine } from "@/lib/retype";
import type { Page } from "@/lib/types";
import { useScan } from "@/lib/use-scan";

/** One line of text that saves itself when you leave it. */
function LineField({ page, line, label, onSave }: { readonly page: Page; readonly line: number; readonly label: string; readonly onSave: (words: Page["words"]) => Promise<void> }): ReactNode {
  const text = shareableWords(page).filter((word) => word.line === line).map((word) => word.text).join(" ");
  const [typed, setTyped] = useState<string | null>(null);
  const save = (): void => {
    if (typed !== null && typed !== text) void onSave(retypeLine(page, line, typed)).catch((error: unknown) => problem("That line didn't save", error));
    setTyped(null);
  };
  return <Field label={label} hideLabel value={typed ?? text} onChangeText={setTyped} onBlur={save} multiline submitBehavior="blurAndSubmit" returnKeyType="done" autoCorrect={false} />;
}

export default function TextScreen(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const { retype } = useLibrary();
  const [copied, setCopied] = useState(false);
  const [fixing, setFixing] = useState(false);
  const text = scan ? textOf(scan) : "";
  if (!scan || !text) return <Screen><Empty icon="text" title="No text found">{"We couldn't read any words here. A brighter, sharper photo usually helps."}</Empty></Screen>;
  return (
    <>
      <Stack.Screen options={{ title: fixing ? "Fix the text" : "Text", headerRight: () => <BarText title={fixing ? "Done" : "Fix"} strong={fixing} onPress={() => { setFixing(!fixing); setCopied(false); }} /> }} />
      <Screen>
        {fixing ? (
          <>
            <Txt kind="small">Tap a line to correct it. Your fixes are used for search, copying, Word and the PDF. The picture of the page stays as it is.</Txt>
            {scan.pages.map((page, index) => (
              <FixPage key={page.id} page={page} title={scan.pages.length > 1 ? `Page ${index + 1}` : null} onSave={(words) => retype(scan.id, page.id, words)} />
            ))}
          </>
        ) : (
          <>
            <Button title={copied ? "Copied" : "Copy all text"} icon={copied ? "check" : "copy"} onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))} />
            {helperState() === "none" ? null : <Button title="Summarize" look="plain" icon="spark" onPress={() => router.push(`/scan/${scan.id}/ask`)} />}
            <Button title="Translate" look="plain" icon="translate" onPress={() => router.push(`/scan/${scan.id}/translate`)} />
            <Card style={{ padding: 16 }}><Txt selectable>{text}</Txt></Card>
          </>
        )}
      </Screen>
    </>
  );
}

function FixPage({ page, title, onSave }: { readonly page: Page; readonly title: string | null; readonly onSave: (words: Page["words"]) => Promise<void> }): ReactNode {
  const lines = [...new Set(shareableWords(page).map(({ line }) => line))];
  return (
    <>
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      {lines.map((line, index) => <LineField key={line} page={page} line={line} label={`Line ${index + 1}`} onSave={onSave} />)}
    </>
  );
}
