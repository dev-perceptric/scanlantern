// All business cards together, to send or export at once.
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Screen } from "@/components/Screen";
import { Button, Empty, Row, Rows, Txt } from "@/components/ui";
import { cardsCsv, contactOf, vCard } from "@/lib/contact";
import { shareContact, shareSpreadsheet } from "@/lib/disk";
import { useLibrary } from "@/lib/library";
import { useTask } from "@/lib/use-scan";

export default function Cards(): ReactNode {
  const { scans } = useLibrary();
  const router = useRouter();
  const { working, run } = useTask("The cards weren't shared");
  const cards = (scans ?? []).filter(({ kind, pages }) => kind === "card" && pages.length);
  if (!cards.length) return <Screen><Empty icon="card" title="No business cards yet">Scan one and it shows up here.</Empty></Screen>;
  const contacts = cards.map(contactOf);
  return (
    <Screen>
      <Button title="Share all contacts" icon="share" busy={working} onPress={() => void run(() => shareContact("Business cards", contacts.map(vCard).join("")))} />
      <Txt kind="small">Open the file on an iPhone or Mac, and Contacts offers to add them all.</Txt>
      <Button title="Share spreadsheet" look="plain" icon="table" disabled={working} onPress={() => void run(() => shareSpreadsheet("Business cards", cardsCsv(contacts)))} />
      <Rows items={cards} keyOf={({ id }) => id} render={(scan) => {
        const { job, company } = contactOf(scan);
        return (
          <Row label={scan.title} onPress={() => router.push(`/scan/${scan.id}`)}>
            <Txt kind="strong" numberOfLines={1}>{scan.title}</Txt>
            {job || company ? <Txt kind="small" numberOfLines={2}>{[job, company].filter(Boolean).join(", ")}</Txt> : null}
          </Row>
        );
      }} />
    </Screen>
  );
}
