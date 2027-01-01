import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Txt } from "@/components/ui";
import { textOf } from "@/lib/page";
import { useScan } from "@/lib/use-scan";

export default function TextScreen(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const text = scan ? textOf(scan) : "";
  return (
    <Screen>
      {text ? (
        <>
          <Button title={copied ? "Copied" : "Copy all text"} icon={copied ? "check" : "copy"} onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))} />
          <Button title="Translate" look="plain" icon="translate" onPress={() => scan && router.push(`/scan/${scan.id}/translate`)} />
          <Card style={{ padding: 16 }}><Txt selectable>{text}</Txt></Card>
        </>
      ) : (
        <Empty icon="text" title="No text found">{"We couldn't read any words here. A brighter, sharper photo usually helps."}</Empty>
      )}
    </Screen>
  );
}
