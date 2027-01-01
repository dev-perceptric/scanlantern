// The date, total and currency of a receipt. Reading paper isn't perfect, so each can be corrected.
import { useState, type ReactNode } from "react";
import { StyleSheet, View, type TextInputProps } from "react-native";
import { useLibrary } from "@/lib/library";
import { plainAmount, readAmount } from "@/lib/money";
import { phoneRegion, readDate } from "@/lib/receipt";
import { dayName } from "@/lib/title";
import type { Receipt, Scan } from "@/lib/types";
import { problem } from "./dialogs";
import { Field } from "./Field";
import { Notice, Txt } from "./ui";

interface ValueProps extends Pick<TextInputProps, "keyboardType" | "autoCapitalize" | "maxLength" | "placeholder"> {
  readonly label: string;
  readonly shown: string;
  /** Returns false when the text can't be used. An empty text clears the value. */
  readonly save: (text: string) => boolean;
  readonly onWrong: (wrong: boolean) => void;
}

function Value({ shown, save, onWrong, ...rest }: ValueProps): ReactNode {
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
  const { change } = useLibrary();
  const [wrong, setWrong] = useState<string | null>(null);
  const receipt: Receipt = scan.receipt ?? { date: null, total: null, currency: null };
  const edit = (part: Partial<Receipt>): true => {
    void change(scan.id, { receipt: { ...receipt, ...part } }).catch((error: unknown) => problem("That didn't save", error));
    return true;
  };
  const help = (text: string) => (bad: boolean) => setWrong(bad ? text : null);

  return (
    <View style={styles.wrap}>
      <View style={styles.pair}>
        <View style={styles.wide}>
          <Value
            label="Total"
            shown={receipt.total === null ? "" : plainAmount(receipt.total, receipt.currency)}
            placeholder="Add the total"
            keyboardType="decimal-pad"
            onWrong={help(TOTAL_HELP)}
            save={(text) => {
              const total = readAmount(text, receipt.currency);
              return (text === "" || total !== null) && edit({ total });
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
      {wrong ? <Notice icon="warn" tone="warn">{wrong}</Notice> : <Txt kind="small">{receipt.total === null ? "We couldn't find the total on this one. Type it in and it joins your receipts list." : "It's worth a quick check against the paper. Tap anything that needs fixing."}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 }, pair: { flexDirection: "row", gap: 10 }, wide: { flex: 2 }, narrow: { flex: 1 } });
