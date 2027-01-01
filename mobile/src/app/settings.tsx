import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Switch } from "react-native";
import { useLock } from "@/components/Lock";
import { Screen } from "@/components/Screen";
import { Card, Icon, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { THEMES, useTheme, type ThemeChoice } from "@/lib/theme";

const THEME_LABEL: Readonly<Record<ThemeChoice, string>> = { auto: "Auto, like your iPhone", day: "Day", night: "Night" };

export default function Settings(): ReactNode {
  const { colors, choice, choose } = useTheme();
  const lock = useLock();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  return (
    <Screen>
      <SectionTitle>Privacy</SectionTitle>
      <Card>
        <Row right={<Switch accessibilityLabel="Lock with Face ID" value={lock.enabled} onValueChange={(on) => void lock.setEnabled(on).then(setNote)} trackColor={{ true: colors.lamp }} />}>
          <Txt kind="strong">Lock with Face ID</Txt>
          <Txt kind="small">Asks when you open the app, and after a minute away.</Txt>
        </Row>
      </Card>
      {note ? <Notice>{note}</Notice> : null}
      <Txt kind="small">{"Your scans stay on this iPhone. There's no account and no tracking. If your iPhone backs up to iCloud, your scans are part of that backup."}</Txt>
      <SectionTitle>Theme</SectionTitle>
      <Rows
        items={THEMES}
        keyOf={(theme) => theme}
        render={(theme) => (
          <Row chevron={false} label={THEME_LABEL[theme]} selected={choice === theme} onPress={() => choose(theme)} right={choice === theme ? <Icon name="check" color={colors.lampInk} /> : null}>
            <Txt shade="title">{THEME_LABEL[theme]}</Txt>
          </Row>
        )}
      />
      <Card>
        <Row label="Font licenses" onPress={() => router.push("/licenses")}><Txt shade="title">Font licenses</Txt></Row>
      </Card>
      <Txt kind="small" shade="label" style={{ textAlign: "center" }}>{`Version ${Constants.expoConfig?.version ?? ""}`}</Txt>
    </Screen>
  );
}
