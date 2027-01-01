import * as Clipboard from "expo-clipboard";
import { useEffect, useState, type ReactNode } from "react";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Row, Rows, Skeleton, Txt } from "@/components/ui";
import { languages, shareWord, translate, type Language } from "@/lib/disk";
import type { Paragraph } from "@/lib/paragraphs";
import { fileName, paragraphsOn } from "@/lib/title";
import { useScan, useTask } from "@/lib/use-scan";

interface Result {
  readonly language: Language;
  readonly pages: readonly (readonly Paragraph[])[];
}

const textOn = (pages: Result["pages"]): string => pages.map((page) => page.map(({ text }) => text).join("\n\n")).join("\n\n");

export default function Translate(): ReactNode {
  const scan = useScan();
  const { working, run } = useTask("That didn't translate");
  const sharing = useTask("The Word file wasn't shared");
  const [known, setKnown] = useState<readonly Language[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    languages().then(setKnown, () => setKnown([]));
  }, []);

  const pages = scan?.pages.map((page) => paragraphsOn(scan, page)) ?? [];
  const pick = (language: Language): void => void run(async () => {
    const texts = await translate(pages.flat().map(({ text }) => text), language.code);
    let at = 0;
    setCopied(false);
    setResult({ language, pages: pages.map((page) => page.map((paragraph) => ({ ...paragraph, text: texts[at++] ?? paragraph.text }))) });
  });

  if (!scan || !pages.flat().length) return <Screen><Empty icon="text" title="No text to translate">{"We couldn't read any words here. A brighter, sharper photo usually helps."}</Empty></Screen>;
  if (known === null) return <Screen><Skeleton /></Screen>;
  if (!known.length) return <Screen><Empty icon="translate" title="Translation needs iOS 18">{"Apple's translator comes with iOS 18 and later. In your iPhone's Settings, tap General, then Software Update to see if yours can get it."}</Empty></Screen>;
  if (result) {
    const text = textOn(result.pages);
    return (
      <Screen>
        <Txt kind="title">{result.language.name}</Txt>
        <Button title={copied ? "Copied" : "Copy all text"} icon={copied ? "check" : "copy"} onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))} />
        <Button title="Share as Word" look="plain" icon="document" busy={sharing.working} onPress={() => void sharing.run(() => shareWord(fileName(`${scan.title} ${result.language.name}`), result.pages))} />
        <Button title="Pick another language" look="text" icon="translate" onPress={() => setResult(null)} />
        <Card style={{ padding: 16 }}><Txt selectable>{text}</Txt></Card>
        <Txt kind="small">A computer translated this, so ask a person to check anything important.</Txt>
      </Screen>
    );
  }
  return (
    <Screen>
      <Txt kind="title">Translate to</Txt>
      <Txt kind="small">{"This runs on your iPhone with Apple's translator. The first time you use a language, your iPhone may ask to download it."}</Txt>
      <Rows items={known} keyOf={({ code }) => code} render={(language) => <Row label={language.name} disabled={working} onPress={() => pick(language)}><Txt>{language.name}</Txt></Row>} />
    </Screen>
  );
}
