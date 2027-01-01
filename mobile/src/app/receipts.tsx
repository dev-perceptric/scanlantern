import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Chips } from "@/components/Chips";
import { Screen } from "@/components/Screen";
import { Button, Empty, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { PLAIN_PDF, sharePdf, shareSpreadsheet } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { money } from "@/lib/money";
import { byMonth, CATEGORY_NAME, copiesOf, receiptDay, receiptsCsv, reportOf } from "@/lib/receipt-list";
import { foldersOf } from "@/lib/shelf";
import { dayName, fileName, monthName, sumsText } from "@/lib/title";
import { CATEGORIES, type Category } from "@/lib/types";
import { useTask } from "@/lib/use-scan";

export default function Receipts(): ReactNode {
  const { scans } = useLibrary();
  const router = useRouter();
  const { working, run } = useTask("The spreadsheet wasn't shared");
  const reporting = useTask("The report wasn't shared");
  const [category, setCategory] = useState<Category | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const all = (scans ?? []).filter(({ kind }) => kind === "receipt");
  const receipts = all.filter(({ receipt, folder: own }) => (!category || receipt?.category === category) && (!folder || own === folder));
  const categories = CATEGORIES.filter((item) => all.some(({ receipt }) => receipt?.category === item));
  const folders = foldersOf(all);
  const name = [folder ?? "Receipts", category && CATEGORY_NAME[category]].filter(Boolean).join(", ");
  const share = (): Promise<void> => {
    const sorted = [...receipts].sort((a, b) => receiptDay(a).localeCompare(receiptDay(b)));
    return sharePdf({ name: fileName(name), title: name, pages: sorted.flatMap(({ pages }) => pages), password: null, cards: false, stamp: null, look: { ...PLAIN_PDF, small: true }, report: reportOf(sorted, name) });
  };
  if (!all.length) return <Screen><Empty icon="receipt" title="No receipts yet">Scan one and its total shows up here.</Empty></Screen>;

  const missing = receipts.filter(({ receipt }) => receipt?.total == null).length;
  return (
    <Screen>
      {folders.length || categories.length > 1 ? (
        <Chips
          chips={[
            { label: "All", on: !category && !folder, pick: () => { setCategory(null); setFolder(null); } },
            ...folders.map((item) => ({ label: item, on: folder === item, pick: () => setFolder(folder === item ? null : item) })),
            ...categories.map((item) => ({ label: CATEGORY_NAME[item], on: category === item, pick: () => setCategory(category === item ? null : item) })),
          ]}
        />
      ) : null}
      {receipts.length ? (
        <>
          <Button title="Share report" icon="share" busy={reporting.working} disabled={working} onPress={() => void reporting.run(share)} />
          <Txt kind="small">A PDF with a list, the sums for each category, and a picture of every receipt. Put a trip in its own folder to get a report for it.</Txt>
          <Button title="Share spreadsheet" look="plain" icon="table" busy={working} disabled={reporting.working} onPress={() => void run(() => shareSpreadsheet(fileName(name), receiptsCsv(receipts)))} />
        </>
      ) : <Empty icon="receipt" title="Nothing here">No receipt fits what you picked.</Empty>}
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
