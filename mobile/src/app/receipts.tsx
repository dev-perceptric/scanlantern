import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Empty, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { shareSpreadsheet } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { money } from "@/lib/money";
import { byMonth, copiesOf, receiptDay, receiptsCsv } from "@/lib/receipt-list";
import { dayName, monthName, sumsText } from "@/lib/title";
import { useTask } from "@/lib/use-scan";

export default function Receipts(): ReactNode {
  const { scans } = useLibrary();
  const router = useRouter();
  const { working, run } = useTask("The spreadsheet wasn't shared");
  const receipts = (scans ?? []).filter(({ kind }) => kind === "receipt");
  if (!receipts.length) return <Screen><Empty icon="receipt" title="No receipts yet">Scan one and its total shows up here.</Empty></Screen>;

  const missing = receipts.filter(({ receipt }) => receipt?.total == null).length;
  return (
    <Screen>
      <Button title="Share spreadsheet" icon="table" busy={working} onPress={() => void run(() => shareSpreadsheet("Receipts", receiptsCsv(receipts)))} />
      <Txt kind="small">Opens in Numbers, Excel or Google Sheets, with one row for each receipt.</Txt>
      {missing ? <Notice icon="warn" tone="warn">{missing === 1 ? "One receipt has no total yet, so it isn't counted. Tap it to add one." : `${missing} receipts have no total yet, so they aren't counted. Tap one to add it.`}</Notice> : null}
      {byMonth(receipts).map(({ month, scans: list }) => (
        <View key={month} style={styles.month}>
          <SectionTitle>{monthName(month)}</SectionTitle>
          {sumsText(list) ? <Txt kind="title">{sumsText(list)}</Txt> : null}
          <Rows
            items={list}
            keyOf={(scan) => scan.id}
            render={(scan) => {
              const total = scan.receipt?.total == null ? "No total" : money(scan.receipt.total, scan.receipt.currency);
              const date = dayName(receiptDay(scan));
              return (
                <Row label={`${scan.title}, ${total}, ${date}${copiesOf(scan, receipts).length ? ", maybe a copy" : ""}`} onPress={() => router.push(`/scan/${scan.id}`)} right={<Txt kind="strong">{total}</Txt>}>
                  <Txt kind="strong" numberOfLines={2}>{scan.title}</Txt>
                  <Txt kind="small">{copiesOf(scan, receipts).length ? `${date}. Maybe a copy` : date}</Txt>
                </Row>
              );
            }}
          />
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ month: { gap: 10 } });
