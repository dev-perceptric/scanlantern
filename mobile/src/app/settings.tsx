import Constants from "expo-constants";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useState, type ReactNode } from "react";
import { Alert, Platform, Switch } from "react-native";
import { useLock } from "@/components/Lock";
import { Screen } from "@/components/Screen";
import { Button, Card, Divider, Icon, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { PRIVACY_EMAIL, SITE, SUPPORT_EMAIL } from "@/lib/config";
import { useSession } from "@/lib/session";
import { THEMES, useTheme, type ThemeChoice } from "@/lib/theme";

const THEME_LABEL: Readonly<Record<ThemeChoice, string>> = { auto: "Auto, like your iPhone", day: "Day", night: "Night" };

export default function Settings(): ReactNode {
  const { me, logOut } = useSession();
  const { colors, choice, choose } = useTheme();
  const lock = useLock();
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [mailNote, setMailNote] = useState<string | null>(null);

  const mail = (address: string, subject: string): void => {
    void Linking.openURL(`mailto:${address}?subject=${encodeURIComponent(subject)}`).catch(() => setMailNote(`This iPhone has no mail app set up. Write to ${address} from any device.`));
  };
  const askLogOut = (): void => {
    if (Platform.OS === "web") void logOut();
    else Alert.alert("Log out?", "Alerts to this iPhone stop until you log in again.", [{ text: "Cancel", style: "cancel" }, { text: "Log out", style: "destructive", onPress: () => void logOut() }]);
  };

  return (
    <Screen>
      <SectionTitle>Privacy</SectionTitle>
      <Card>
        <Row right={<Switch accessibilityLabel="Lock with Face ID" value={lock.enabled} onValueChange={(on) => void lock.setEnabled(on).then(setLockNote)} trackColor={{ true: colors.lamp }} />}>
          <Txt shade="title">Lock with Face ID</Txt>
          <Txt kind="small">Asks when you open the app, and after a minute away.</Txt>
        </Row>
      </Card>
      {lockNote ? <Notice>{lockNote}</Notice> : null}

      <SectionTitle>Theme</SectionTitle>
      <Rows items={THEMES} keyOf={(theme) => theme} render={(theme) => (
        <Row chevron={false} label={THEME_LABEL[theme]} selected={choice === theme} onPress={() => choose(theme)} right={choice === theme ? <Icon name="check" color={colors.lampInk} /> : null}>
          <Txt shade="title">{THEME_LABEL[theme]}</Txt>
        </Row>
      )} />

      <SectionTitle>Account</SectionTitle>
      <Card>
        <Row>
          <Txt kind="label">Logged in as</Txt>
          <Txt shade="title" selectable>{me?.user.email ?? ""}</Txt>
        </Row>
        <Divider />
        <Row onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/legal/privacy`)}><Txt shade="title">Privacy policy</Txt></Row>
        <Divider />
        <Row onPress={() => mail(SUPPORT_EMAIL, "ScanLantern for iPhone")}><Txt shade="title">Email support</Txt></Row>
        <Divider />
        <Row hint="Opens an email to our privacy team" onPress={() => mail(PRIVACY_EMAIL, "Delete my account")}><Txt shade="title">Delete my account</Txt></Row>
      </Card>
      {mailNote ? <Notice>{mailNote}</Notice> : null}
      <Button title="Log out" look="danger" onPress={askLogOut} />
      <Txt kind="small" shade="label" style={{ textAlign: "center" }}>{`Version ${Constants.expoConfig?.version ?? ""}`}</Txt>
    </Screen>
  );
}
