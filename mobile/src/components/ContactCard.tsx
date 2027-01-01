// What a business card says, and the way to keep it. Fixes happen in Apple's contact form, before anything is saved.
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { contactFrom, vCard } from "@/lib/contact";
import { addContact, shareContact } from "@/lib/disk";
import { shareableWords } from "@/lib/page";
import { fileName } from "@/lib/title";
import type { Scan } from "@/lib/types";
import { useTask } from "@/lib/use-scan";
import { Button, Notice, Row, Rows, Txt } from "./ui";

const PHONE_LABEL = { CELL: "Mobile", WORK: "Phone", FAX: "Fax" } as const;

/** Saves a contact file to the phone's contacts, or sends it on. */
export function ContactButtons({ name, vcard }: { readonly name: string; readonly vcard: string }): ReactNode {
  const { working, run } = useTask("The contact wasn't saved");
  const [saved, setSaved] = useState(false);
  return (
    <>
      {saved ? <Notice icon="check">Saved to your contacts.</Notice> : <Button title="Save to Contacts" icon="contact" busy={working} onPress={() => void run(async () => setSaved(await addContact(vcard)))} />}
      <Button title="Share contact" look="plain" icon="share" disabled={working} onPress={() => void run(() => shareContact(fileName(name), vcard))} />
    </>
  );
}

export function ContactCard({ scan }: { readonly scan: Scan }): ReactNode {
  const contact = contactFrom(scan.pages.flatMap((page, index) => shareableWords(page).map((word) => ({ ...word, line: word.line + index * 1000 }))));
  const rows = [
    { label: "Name", value: contact.name },
    { label: "Job", value: contact.job },
    { label: "Company", value: contact.company },
    ...contact.phones.map(({ type, number }) => ({ label: PHONE_LABEL[type], value: number })),
    ...contact.emails.map((value) => ({ label: "Email", value })),
    { label: "Website", value: contact.website },
    { label: "Address", value: contact.address },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value));
  if (!rows.length) return <Notice icon="warn" tone="warn">{"We couldn't read any contact details here. A brighter, sharper photo usually helps."}</Notice>;
  return (
    <View style={styles.wrap}>
      <Rows
        items={rows}
        keyOf={({ label, value }) => `${label} ${value}`}
        render={({ label, value }) => (
          <Row>
            <Txt kind="label">{label}</Txt>
            <Txt selectable>{value}</Txt>
          </Row>
        )}
      />
      <ContactButtons name={scan.title} vcard={vCard(contact)} />
      <Txt kind="small">You can fix anything before it saves. Your iPhone asks for permission the first time.</Txt>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 } });
