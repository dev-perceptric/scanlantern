import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Switch } from "react-native";
import { useLock } from "@/components/Lock";
import { Screen } from "@/components/Screen";
import { Card, Icon, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { usePhoneSearch } from "@/lib/phone-search";
import { useSync, type SyncStep } from "@/lib/sync-state";
import { KEEP_DAYS } from "@/lib/versions";
import { THEMES, useTheme, type ThemeChoice } from "@/lib/theme";

const THEME_LABEL: Readonly<Record<ThemeChoice, string>> = { auto: "Auto, like your iPhone", day: "Day", night: "Night" };

const SYNC_TEXT: Readonly<Record<SyncStep, string>> = {
  working: "Syncing now.",
  done: "Everything is up to date.",
  waiting: "Some scans are still on their way. This can take a few minutes on a slow connection.",
  noCloud: "iCloud isn't available. In your iPhone's Settings, tap your name, then iCloud, and check that iCloud Drive is on.",
  failed: "iCloud didn't answer. We'll try again in a moment.",
};

export default function Settings(): ReactNode {
  const { colors, choice, choose } = useTheme();
  const lock = useLock();
  const search = usePhoneSearch();
  const sync = useSync();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  return (
    <Screen>
      <SectionTitle>Privacy</SectionTitle>
      <Card>
        <Row right={<Switch accessibilityLabel="Lock with Face ID" value={lock.enabled} onValueChange={(on) => void lock.setEnabled(on).then(setNote)} trackColor={{ true: colors.toggle }} />}>
          <Txt kind="strong">Lock with Face ID</Txt>
          <Txt kind="small">Asks when you open the app, and after a minute away.</Txt>
        </Row>
      </Card>
      {note ? <Notice>{note}</Notice> : null}
      <Card>
        <Row right={<Switch accessibilityLabel="Show in iPhone search" value={search.enabled} onValueChange={search.setEnabled} trackColor={{ true: colors.toggle }} />}>
          <Txt kind="strong">Show in iPhone search</Txt>
          <Txt kind="small">{"Swipe down on your Home Screen to find a scan by its name or text. IDs, codes and locked folders never show up there."}</Txt>
        </Row>
      </Card>
      <Txt kind="small">{"There's no ScanLantern account and no tracking. If your iPhone backs up to iCloud, your scans are part of that backup."}</Txt>
      <Card>
        <Row label="Recently deleted" onPress={() => router.push("/trash")}>
          <Txt kind="strong">Recently deleted</Txt>
          <Txt kind="small">{`Scans and pages wait here for ${KEEP_DAYS} days.`}</Txt>
        </Row>
      </Card>
      <Card>
        <Row label="Backup" onPress={() => router.push("/backup")}>
          <Txt kind="strong">Backup</Txt>
          <Txt kind="small">Save all your scans in one locked file, bring them back, or delete everything.</Txt>
        </Row>
      </Card>
      <SectionTitle>iCloud</SectionTitle>
      <Card>
        <Row right={<Switch accessibilityLabel="Sync with iCloud" value={sync.enabled} onValueChange={(on) => setSyncNote(sync.setEnabled(on))} trackColor={{ true: colors.toggle }} />}>
          <Txt kind="strong">Sync with iCloud</Txt>
          <Txt kind="small">Keeps the same scans on all your iPhones.</Txt>
        </Row>
      </Card>
      {syncNote ? <Notice icon="warn" tone="warn">{syncNote}</Notice> : sync.enabled ? <Notice icon={sync.step === "noCloud" || sync.step === "failed" ? "warn" : "cloud"} tone={sync.step === "noCloud" || sync.step === "failed" ? "warn" : "info"}>{SYNC_TEXT[sync.step]}</Notice> : null}
      <Txt kind="small">
        {sync.enabled
          ? "Copies are kept in your own iCloud, including the original page under any black boxes, so you can still undo them. We can't see any of it. If you turn this off, the copies already there stay until you delete them in your iPhone's iCloud storage settings."
          : "While this is off, your scans stay on this iPhone. Turning it on saves copies in your own iCloud, including the original page under any black boxes. We can't see any of it."}
      </Txt>
      <SectionTitle>Theme</SectionTitle>
      <Rows
        items={THEMES}
        keyOf={(theme) => theme}
        render={(theme) => (
          <Row chevron={false} label={THEME_LABEL[theme]} selected={choice === theme} onPress={() => choose(theme)} right={choice === theme ? <Icon name="check" color={colors.title} /> : null}>
            <Txt>{THEME_LABEL[theme]}</Txt>
          </Row>
        )}
      />
      <Card>
        <Row label="Font licenses" onPress={() => router.push("/licenses")}><Txt>Font licenses</Txt></Row>
      </Card>
      <Txt kind="detail">{`Version ${Constants.expoConfig?.version ?? ""}`}</Txt>
    </Screen>
  );
}
