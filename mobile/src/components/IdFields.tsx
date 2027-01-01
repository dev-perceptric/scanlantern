// What an ID says, when it runs out, and a reminder before that day.
import { useState, type ReactNode } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { askReminders } from "@/lib/disk";
import { expiryOf, identityFrom } from "@/lib/identity";
import { useLibrary } from "@/lib/library";
import { shareableWords } from "@/lib/page";
import { dayKey, phoneRegion, readDate } from "@/lib/receipt";
import { useTheme } from "@/lib/theme";
import { dayName } from "@/lib/title";
import type { Expiry, Scan } from "@/lib/types";
import { problem, tell } from "./dialogs";
import { Value } from "./ReceiptFields";
import { Card, Notice, Row, Rows, Txt } from "./ui";

const YEARS = { back: 20, ahead: 30 } as const;

export function IdFields({ scan }: { readonly scan: Scan }): ReactNode {
  const { change } = useLibrary();
  const { colors } = useTheme();
  const [wrong, setWrong] = useState(false);
  const today = new Date();
  const { name, number, birth } = identityFrom(scan.pages.flatMap(shareableWords), phoneRegion(), today);
  const expiry = expiryOf(scan, phoneRegion(), today);
  const over = expiry.date !== null && expiry.date < dayKey(today);
  const save = (part: Partial<Expiry>): true => {
    void change(scan.id, { expiry: { ...expiry, ...part } }).catch((error: unknown) => problem("That didn't save", error));
    return true;
  };
  const remind = async (on: boolean): Promise<void> => {
    if (on && !(await askReminders())) return tell("Notifications are off", "Turn them on for ScanLantern in your iPhone's Settings, and we can remind you.");
    save({ remind: on });
  };
  const rows = [{ label: "Name", value: name }, { label: "Number", value: number }, { label: "Date of birth", value: birth && dayName(birth) }].filter((row): row is { label: string; value: string } => Boolean(row.value));
  return (
    <View style={styles.wrap}>
      {rows.length ? <Rows items={rows} keyOf={({ label }) => label} render={({ label, value }) => <Row><Txt kind="label">{label}</Txt><Txt selectable>{value}</Txt></Row>} /> : null}
      <Value label="Runs out on" shown={expiry.date ? dayName(expiry.date) : ""} placeholder="Add the date" onWrong={setWrong} save={(text) => {
        const date = readDate(text, phoneRegion(), today, YEARS);
        return (text === "" || date !== null) && save({ date, remind: expiry.remind && date !== null });
      }} />
      {wrong ? <Notice icon="warn" tone="warn">{"That date doesn't look right. Try it like 2030-12-05."}</Notice> : null}
      {over ? <Notice icon="warn" tone="warn">This one has run out. You may need to renew it before you can use it.</Notice> : null}
      {expiry.date && !over ? (
        <Card>
          <Row right={<Switch accessibilityLabel="Remind me before it runs out" value={expiry.remind} onValueChange={(on) => void remind(on)} trackColor={{ true: colors.toggle }} />}>
            <Txt kind="strong">Remind me before it runs out</Txt>
            <Txt kind="small">You get a notification two months before, and another one a week before.</Txt>
          </Row>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 } });
