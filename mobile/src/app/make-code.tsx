// Making a QR code for a link, a Wi-Fi network or a piece of text.
import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Image, StyleSheet } from "react-native";
import { Field } from "@/components/Field";
import { BarText } from "@/components/header";
import { Tray } from "@/components/Paper";
import { Screen } from "@/components/Screen";
import { Button, Notice, RADIUS, Segments, Txt } from "@/components/ui";
import { linkText, wifiText } from "@/lib/code";
import { makeCode, shareCode } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { useTask } from "@/lib/use-scan";

const TYPES = [{ value: "link", label: "Link" }, { value: "wifi", label: "Wi-Fi" }, { value: "text", label: "Text" }] as const;
type Type = (typeof TYPES)[number]["value"];
/** Codes with more in them get too fine for many cameras. */
const MAX_TEXT = 800;
const SIZE = 220;

export default function MakeCode(): ReactNode {
  const router = useRouter();
  const { addCode } = useLibrary();
  const { working, run } = useTask("The code didn't work");
  const [type, setType] = useState<Type>("link");
  const [text, setText] = useState("");
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [made, setMade] = useState<{ readonly uri: string; readonly value: string } | null>(null);

  const edit = (set: (value: string) => void) => (value: string): void => {
    set(value);
    setMade(null);
    setWrong(null);
  };
  const make = (): void => {
    const value = type === "link" ? linkText(text.trim()) : type === "wifi" ? text.trim() && wifiText(text.trim(), password) : text.trim();
    if (!value) return setWrong(type === "link" ? "That doesn't look like a link. Try it like example.com/menu." : type === "wifi" ? "Type the name of the network first." : "Type something first.");
    void run(async () => setMade({ uri: await makeCode(value), value }));
  };
  const keep = (): void => void run(async () => {
    const scan = await addCode({ value: made?.value ?? "", format: "qr" });
    router.dismissTo("/");
    router.push(`/scan/${scan.id}`);
  });
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Close" onPress={() => router.back()} /> }} />
      <Screen>
        <Segments options={TYPES} value={type} onChange={(next) => { setType(next); setMade(null); setWrong(null); }} />
        {type === "wifi" ? (
          <>
            <Field label="Network name" value={text} onChangeText={edit(setText)} autoCapitalize="none" autoCorrect={false} maxLength={32} />
            <Field label="Network password" value={password} onChangeText={edit(setPassword)} placeholder="Empty for an open network" autoCapitalize="none" autoCorrect={false} spellCheck={false} textContentType="none" autoComplete="off" maxLength={63} />
          </>
        ) : (
          <Field label={type === "link" ? "Link" : "Text"} value={text} onChangeText={edit(setText)} autoCapitalize={type === "link" ? "none" : "sentences"} autoCorrect={type === "text"} keyboardType={type === "link" ? "url" : "default"} multiline={type === "text"} maxLength={MAX_TEXT} />
        )}
        {wrong ? <Notice icon="warn" tone="warn">{wrong}</Notice> : null}
        {made ? (
          <>
            <Tray light={0.4} style={styles.tray}><Image source={{ uri: made.uri }} accessibilityLabel="Your QR code" style={styles.code} /></Tray>
            <Button title="Share code" icon="share" busy={working} onPress={() => void run(() => shareCode(made.uri))} />
            <Button title="Keep it in my scans" look="plain" icon="code" disabled={working} onPress={keep} />
            {type === "wifi" && password ? <Txt kind="small">Anyone who scans this can read the password.</Txt> : null}
          </>
        ) : <Button title="Make code" icon="code" busy={working} onPress={make} />}
        <Txt kind="small">{"The code is made on this iPhone and never runs out, because it doesn't pass through anyone's website."}</Txt>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({ tray: { borderRadius: RADIUS, alignItems: "center", padding: 28 }, code: { width: SIZE, height: SIZE, borderRadius: 8 } });
