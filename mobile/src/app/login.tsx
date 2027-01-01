import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Field, type FieldRef } from "@/components/Field";
import { Lantern } from "@/components/Lantern";
import { Screen } from "@/components/Screen";
import { Button, Notice, Txt } from "@/components/ui";
import { SITE } from "@/lib/config";
import { useSession } from "@/lib/session";

export default function Login(): ReactNode {
  const { logIn, loginNotice } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const passwordField = useRef<FieldRef>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if ((await logIn(email.trim(), password)) === "code") {
        setPassword("");
        router.push("/code");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const notice = error ?? loginNotice;
  return (
    <Screen>
      <View style={[styles.top, { paddingTop: insets.top + 32 }]}>
        <Lantern size={64} />
        <Txt kind="title">Log in to ScanLantern</Txt>
        <Txt style={styles.center}>ScanLantern for iPhone works with your existing account.</Txt>
      </View>
      {notice ? <Notice icon={error ? "medium" : "info"} tone={error ? "medium" : "info"}>{notice}</Notice> : null}
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="username" autoComplete="email" autoCapitalize="none" autoCorrect={false} returnKeyType="next" onSubmitEditing={() => passwordField.current?.focus()} submitBehavior="submit" />
      <Field ref={passwordField} label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => void submit()} />
      <Button title={busy ? "Logging in" : "Log in"} busy={busy} onPress={() => void submit()} />
      <Button title="Forgot password?" look="text" onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/forgot`)} />
    </Screen>
  );
}

const styles = StyleSheet.create({ top: { alignItems: "center", gap: 12, paddingBottom: 16 }, center: { textAlign: "center" } });
