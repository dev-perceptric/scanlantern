// A short summary of a scan, and answers to questions about it, from Apple's model on the phone.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Field } from "@/components/Field";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Skeleton, Txt } from "@/components/ui";
import { answer, helperState, type Answer } from "@/lib/disk";
import { textOf } from "@/lib/page";
import { useScan, useTask } from "@/lib/use-scan";

const MAX_QUESTION = 200;
const CARD = { padding: 16, gap: 6 } as const;
const PART = "This is a long one, so only its first pages were read.";

export default function Ask(): ReactNode {
  const scan = useScan();
  const summing = useTask("The summary didn't work");
  const asking = useTask("That question didn't work");
  const [summary, setSummary] = useState<Answer | null>(null);
  const [question, setQuestion] = useState("");
  const [replies, setReplies] = useState<readonly (Answer & { readonly question: string })[]>([]);
  const state = helperState();
  const text = scan ? textOf(scan) : "";
  const started = useRef(false);

  const sumUp = (): void => void summing.run(async () => setSummary(await answer(text, null)));
  useEffect(() => {
    if (started.current || state !== "ready" || !text) return;
    started.current = true;
    sumUp();
  });
  const ask = (): void => {
    const asked = question.trim();
    if (!asked) return;
    void asking.run(async () => {
      const reply = await answer(text, asked);
      setReplies((now) => [{ ...reply, question: asked }, ...now]);
      setQuestion("");
    });
  };

  if (!text) return <Screen><Empty icon="text" title="No text found">{"We couldn't read any words here. A brighter, sharper photo usually helps."}</Empty></Screen>;
  if (state === "off") return <Screen><Empty icon="spark" title="Turn on Apple Intelligence first">{"In your iPhone's Settings, tap Apple Intelligence & Siri and turn it on. Then your iPhone can sum up scans by itself, without sending them anywhere."}</Empty></Screen>;
  if (state === "loading") return <Screen><Empty icon="spark" title="Almost ready">{"Your iPhone is still downloading Apple's model. This can take a while on a slow connection, so try again a little later."}</Empty></Screen>;
  if (state === "none") return <Screen><Empty icon="spark" title="This iPhone can't do summaries">Summaries need iOS 26 and an iPhone with Apple Intelligence. You can still read and copy the text.</Empty></Screen>;
  return (
    <Screen>
      {summary ? (
        <Card style={CARD}>
          <Txt selectable>{summary.text}</Txt>
          {summary.part ? <Txt kind="small">{PART}</Txt> : null}
        </Card>
      ) : summing.working ? <Skeleton rows={1} /> : <Button title="Try the summary again" look="plain" icon="spark" onPress={sumUp} />}
      <Field label="Ask about this scan" placeholder="When does it end?" value={question} onChangeText={setQuestion} onSubmitEditing={ask} returnKeyType="send" maxLength={MAX_QUESTION} />
      <Button title="Ask" icon="spark" busy={asking.working} disabled={!question.trim() || summing.working} onPress={ask} />
      {replies.map((reply, index) => (
        <Card key={replies.length - index} style={CARD}>
          <Txt kind="label">{reply.question}</Txt>
          <Txt selectable>{reply.text}</Txt>
          {reply.part ? <Txt kind="small">{PART}</Txt> : null}
        </Card>
      ))}
      <Txt kind="small">{"Apple's model on this iPhone writes this, and nothing is sent anywhere. It can make mistakes, so check important things on the page itself."}</Txt>
    </Screen>
  );
}
