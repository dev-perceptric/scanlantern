import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Switch } from "react-native";
import { Field } from "@/components/Field";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Card, Empty, Notice, Row, Txt } from "@/components/ui";
import { sharePdf, sharePicture } from "@/lib/disk";
import { shareableWords } from "@/lib/page";
import { passwordProblem } from "@/lib/password";
import { useTheme } from "@/lib/theme";
import { fileName } from "@/lib/title";
import { useScan, useTask } from "@/lib/use-scan";

export default function Share(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const { colors } = useTheme();
  const { working, run } = useTask("The file wasn't shared");
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  if (!scan?.pages.length) return <Screen><Empty icon="document" title="Nothing to share">This scan has no pages.</Empty></Screen>;

  const wrong = locked ? passwordProblem(password) : null;
  const share = (): void => {
    setTried(true);
    if (wrong) return;
    void run(() =>
      sharePdf({
        name: fileName(scan.title),
        title: scan.title,
        cards: scan.kind === "id",
        password: locked ? password : null,
        pages: scan.pages.map((page) => ({ picture: page.picture, words: shareableWords(page) })),
      }),
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Close" onPress={() => router.back()} /> }} />
      <Screen>
        <Card>
          <Row right={<Switch accessibilityLabel="Ask for a password" value={locked} onValueChange={setLocked} trackColor={{ true: colors.lamp }} />}>
            <Txt kind="strong">Ask for a password</Txt>
            <Txt kind="small">People need it to open the PDF.</Txt>
          </Row>
        </Card>
        {locked ? (
          <>
            <Field label="Password" value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false} spellCheck={false} textContentType="none" autoComplete="off" />
            {tried && wrong ? <Notice icon="medium" tone="medium">{wrong}</Notice> : <Txt kind="small">{"Send it in a separate message. We can't recover it if it's lost, but your scan here stays open to you."}</Txt>}
          </>
        ) : null}
        <Txt kind="small">{`The file is called ${fileName(scan.title)}.pdf. You can change the name on the scan's page.`}</Txt>
        <Button title="Share PDF" icon="share" busy={working} onPress={share} />
        {locked ? null : scan.pages.map((page, index) => <Button key={page.id} title={scan.pages.length > 1 ? `Share page ${index + 1} as a picture` : "Share as a picture"} look="plain" icon="photos" disabled={working} onPress={() => void run(() => sharePicture(page.picture))} />)}
      </Screen>
    </>
  );
}
