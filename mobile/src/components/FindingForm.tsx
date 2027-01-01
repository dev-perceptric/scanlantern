// Change a finding's status, or add a comment. Both open as sheets and show the server's answer on the finding behind them.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { STATUS_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { FindingDetail, FindingStatus, One } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { useTheme } from "@/lib/theme";
import { Field } from "./Field";
import { BarText } from "./header";
import { Screen } from "./Screen";
import { Icon, Notice, Row, Rows, Txt } from "./ui";

const MAX_NOTE = 1000;
const SETTABLE: readonly { readonly status: FindingStatus; readonly text: string }[] = [
  { status: "open", text: "It still needs a fix." },
  { status: "accepted", text: "You know about it and can live with it." },
  { status: "false_positive", text: "The scanner got this one wrong." },
];

export function FindingForm({ mode }: { readonly mode: "status" | "comment" }): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { api, canEdit } = useSession();
  const { colors } = useTheme();
  const finding = useResource<One<FindingDetail>>(`/findings/${id}`);
  const [picked, setPicked] = useState<FindingStatus | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = picked ?? finding.data?.data.status ?? null;
  const ready = canEdit && !busy && (mode === "comment" ? note.trim() !== "" : picked !== null && picked !== finding.data?.data.status);

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const body = mode === "comment" ? { note: note.trim() } : { status, note: note.trim() };
      finding.replace(await api<One<FindingDetail>>(`/findings/${id}/${mode === "comment" ? "comments" : "status"}`, { method: "POST", body }));
      if (Platform.OS === "ios") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't save. Try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: mode === "comment" ? "Add a comment" : "Change status",
          headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />,
          headerRight: () => <BarText title={busy ? "Saving" : "Save"} strong disabled={!ready} onPress={() => void save()} />,
        }}
      />
      <Screen>
        {error ? <Notice icon="medium" tone="medium">{error}</Notice> : null}
        {mode === "status" ? (
          <Rows
            items={SETTABLE}
            keyOf={(item) => item.status}
            render={(item) => (
              <Row chevron={false} selected={status === item.status} label={`${STATUS_LABEL[item.status]}. ${item.text}`} onPress={() => setPicked(item.status)} right={status === item.status ? <Icon name="check" color={colors.lampInk} /> : null}>
                <Txt kind="strong">{STATUS_LABEL[item.status]}</Txt>
                <Txt kind="small">{item.text}</Txt>
              </Row>
            )}
          />
        ) : null}
        <Field label={mode === "comment" ? "Comment" : "Note (optional)"} value={note} onChangeText={setNote} multiline maxLength={MAX_NOTE} autoFocus={mode === "comment"} placeholder={mode === "comment" ? "What should your team know?" : "Why? Your team sees this in the history."} style={{ minHeight: 110, textAlignVertical: "top" }} />
      </Screen>
    </>
  );
}
