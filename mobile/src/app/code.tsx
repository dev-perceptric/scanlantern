import { useState, type ReactNode } from "react";
import { Field } from "@/components/Field";
import { Screen } from "@/components/Screen";
import { Button, Notice, Txt } from "@/components/ui";
import { useSession } from "@/lib/session";

export default function Code(): ReactNode {
  const { sendCode } = useSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await sendCode(code.trim());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Try again.");
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Txt>Enter the 6-digit code from your authenticator app. Lost your phone? One of your backup codes works too.</Txt>
      {error ? <Notice icon="medium" tone="medium">{error}</Notice> : null}
      <Field label="Code" value={code} onChangeText={setCode} autoFocus textContentType="oneTimeCode" autoComplete="one-time-code" keyboardType="ascii-capable" autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={() => void submit()} />
      <Button title={busy ? "Checking" : "Log in"} busy={busy} disabled={!code.trim()} onPress={() => void submit()} />
    </Screen>
  );
}
