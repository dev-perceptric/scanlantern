// Fixing what was read from a business card.
import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Field } from "@/components/Field";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Empty, Txt } from "@/components/ui";
import { contactOf, PHONE_LABEL } from "@/lib/contact";
import { useLibrary } from "@/lib/library";
import type { Contact, Scan } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const TEXTS = [
  { key: "name", label: "Name" },
  { key: "job", label: "Job" },
  { key: "company", label: "Company" },
  { key: "website", label: "Website" },
  { key: "address", label: "Address" },
] as const;

const tidy = (text: string | null): string | null => text?.trim() || null;
const replaced = <T,>(items: readonly T[], at: number, next: T): readonly T[] => items.map((item, index) => (index === at ? next : item));

function Form({ scan }: { readonly scan: Scan }): ReactNode {
  const router = useRouter();
  const { change } = useLibrary();
  const { working, run } = useTask("The details didn't save");
  const [contact, setContact] = useState<Contact>(() => contactOf(scan));
  const save = (next: Contact | null): Promise<void> =>
    run(async () => {
      await change(scan.id, { contact: next });
      router.back();
    });
  const done = (): Promise<void> => save({ name: tidy(contact.name), job: tidy(contact.job), company: tidy(contact.company), website: tidy(contact.website), address: tidy(contact.address), phones: contact.phones.map((phone) => ({ ...phone, number: phone.number.trim() })).filter(({ number }) => number), emails: contact.emails.map((email) => email.trim()).filter(Boolean) });
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />, headerRight: () => <BarText title={working ? "Saving" : "Save"} strong disabled={working} onPress={() => void done()} /> }} />
      <Screen>
        {TEXTS.slice(0, 3).map(({ key, label }) => <Field key={key} label={label} value={contact[key] ?? ""} onChangeText={(text) => setContact({ ...contact, [key]: text })} autoCapitalize="words" autoCorrect={false} />)}
        {contact.phones.map((phone, index) => <Field key={index} label={PHONE_LABEL[phone.type]} value={phone.number} onChangeText={(number) => setContact({ ...contact, phones: replaced(contact.phones, index, { ...phone, number }) })} keyboardType="phone-pad" />)}
        <Button title="Add a phone number" look="text" onPress={() => setContact({ ...contact, phones: [...contact.phones, { type: "WORK", number: "" }] })} />
        {contact.emails.map((email, index) => <Field key={index} label="Email" value={email} onChangeText={(text) => setContact({ ...contact, emails: replaced(contact.emails, index, text) })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />)}
        <Button title="Add an email" look="text" onPress={() => setContact({ ...contact, emails: [...contact.emails, ""] })} />
        {TEXTS.slice(3).map(({ key, label }) => <Field key={key} label={label} value={contact[key] ?? ""} onChangeText={(text) => setContact({ ...contact, [key]: text })} autoCapitalize={key === "website" ? "none" : "words"} autoCorrect={false} keyboardType={key === "website" ? "url" : "default"} />)}
        {scan.contact ? <Button title="Read it from the card again" look="plain" disabled={working} onPress={() => void save(null)} /> : null}
        <Txt kind="small">Leave a field empty to remove it.</Txt>
      </Screen>
    </>
  );
}

export default function ContactScreen(): ReactNode {
  const scan = useScan();
  return scan ? <Form scan={scan} /> : <Screen><Empty icon="card" title="This card is gone">It was deleted.</Empty></Screen>;
}
