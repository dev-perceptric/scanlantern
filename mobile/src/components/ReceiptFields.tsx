// The date, total and currency of a receipt. Reading paper isn't perfect, so each can be corrected.
import { useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Switch, View, type TextInputProps } from "react-native";
import { useLibrary } from "@/lib/library";
import { plainAmount, readAmount } from "@/lib/money";
import { CATEGORY_NAME, copiesOf } from "@/lib/receipt-list";
import { phoneRegion, readDate } from "@/lib/receipt";
import { useTheme } from "@/lib/theme";
import { dayName } from "@/lib/title";
import { CATEGORIES, type Receipt, type Scan } from "@/lib/types";
import { Chips } from "./Chips";
import { problem } from "./dialogs";
import { Field } from "./Field";
import { Button, Card, Notice, Row, Txt } from "./ui";

interface ValueProps extends Pick<TextInputProps, "keyboardType" | "autoCapitalize" | "maxLength" | "placeholder"> {
  readonly label: string;
  readonly shown: string;
  /** Returns false when the text can't be used. An empty text clears the value. */
  readonly save: (text: string) => boolean;
  readonly onWrong: (wrong: boolean) => void;
}

/** A field that checks what was typed before it saves. */
export function Value({ shown, save, onWrong, ...rest }: ValueProps): ReactNode {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = (): void => {
    if (draft === null) return;
    const good = draft.trim() === shown || save(draft.trim());
    onWrong(!good);
    if (good) setDraft(null);
  };
  return <Field value={draft ?? shown} onChangeText={setDraft} onBlur={finish} submitBehavior="blurAndSubmit" returnKeyType="done" autoCorrect={false} selectTextOnFocus {...rest} />;
}

const DATE_HELP = "That date doesn't look right. Try it like 2026-12-05.";
const TOTAL_HELP = "That total doesn't look right. Try it like 12.50.";
const CURRENCY_HELP = "Currencies have three letters, such as USD or EUR.";

export function ReceiptFields({ scan }: { readonly scan: Scan }): ReactNode {
  const { change, scans } = useLibrary();
  const router = useRouter();
  const { colors } = useTheme();
  const [wrong, setWrong] = useState<string | null>(null);
  const receipt: Receipt = scan.receipt ?? { date: null, total: null, currency: null };
  const edit = (part: Partial<Receipt>): true => {
    void change(scan.id, { receipt: { ...receipt, ...part } }).catch((error: unknown) => problem("That didn't save", error));
    return true;
  };
  const refund = receipt.total !== null && receipt.total < 0;
  const copies = copiesOf(scan, scans ?? []);
  const help = (text: string) => (bad: boolean) => setWrong(bad ? text : null);

  return (
    <View style={styles.wrap}>
      {copies.length ? (
        <>
          <Notice icon="warn" tone="warn">{"You have another receipt with the same shop, day and total. If this is a copy, delete one so it isn't counted twice."}</Notice>
          <View style={styles.pair}>
            <Button title="See the other" look="plain" onPress={() => router.push(`/scan/${copies[0].id}`)} style={styles.half} />
            <Button title="Keep both" look="plain" onPress={() => edit({ counted: true })} style={styles.half} />
          </View>
        </>
      ) : null}
      <View style={styles.pair}>
        <View style={styles.wide}>
          <Value
            label="Total"
            shown={receipt.total === null ? "" : plainAmount(Math.abs(receipt.total), receipt.currency)}
            placeholder="Add the total"
            keyboardType="decimal-pad"
            onWrong={help(TOTAL_HELP)}
            save={(text) => {
              const total = readAmount(text, receipt.currency);
              return (text === "" || total !== null) && edit({ total: total !== null && refund ? -total : total });
            }}
          />
        </View>
        <View style={styles.narrow}>
          <Value label="Currency" shown={receipt.currency ?? ""} placeholder="USD" autoCapitalize="characters" maxLength={3} onWrong={help(CURRENCY_HELP)} save={(text) => (text === "" || /^[a-z]{3}$/i.test(text)) && edit({ currency: text.toUpperCase() || null })} />
        </View>
      </View>
      <Value
        label="Date"
        shown={receipt.date ? dayName(receipt.date) : ""}
        placeholder="Add the date"
        onWrong={help(DATE_HELP)}
        save={(text) => {
          const date = readDate(text, phoneRegion(), new Date());
          return (text === "" || date !== null) && edit({ date });
        }}
      />
      <Value
        label="Tax"
        shown={receipt.tax == null ? "" : plainAmount(Math.abs(receipt.tax), receipt.currency)}
        placeholder="Add the tax"
        keyboardType="decimal-pad"
        onWrong={help(TOTAL_HELP)}
        save={(text) => {
          const tax = readAmount(text, receipt.currency);
          return (text === "" || tax !== null) && edit({ tax });
        }}
      />
      <Txt kind="label">Category</Txt>
      <Chips chips={CATEGORIES.map((category) => ({ label: CATEGORY_NAME[category], on: receipt.category === category, pick: () => void edit({ category: receipt.category === category ? null : category }) }))} />
      {receipt.total === null ? null : (
        <Card>
          <Row right={<Switch accessibilityLabel="This is a refund" value={refund} onValueChange={(on) => void edit({ total: Math.abs(receipt.total ?? 0) * (on ? -1 : 1) })} trackColor={{ true: colors.toggle }} />}>
            <Txt kind="strong">This is a refund</Txt>
            <Txt kind="small">{"It's taken off what you spent."}</Txt>
          </Row>
        </Card>
      )}
      {wrong ? <Notice icon="warn" tone="warn">{wrong}</Notice> : <Txt kind="small">{receipt.total === null ? "We couldn't find the total on this one. Type it in and it joins your receipts list." : "It's worth a quick check against the paper. Tap anything that needs fixing."}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 }, pair: { flexDirection: "row", gap: 10 }, half: { flexGrow: 1, flexBasis: "45%" }, wide: { flex: 2 }, narrow: { flex: 1 } });
