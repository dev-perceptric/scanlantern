// What a code holds. Links never open on their own: you see the real site first.
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useState, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import { readCode, type CodeContent } from "@/lib/code";
import { addEvent, joinWifi } from "@/lib/disk";
import type { CalendarEvent, Code } from "@/lib/types";
import { useTask } from "@/lib/use-scan";
import { ContactButtons } from "./ContactCard";
import { Button, Card, Notice, Txt } from "./ui";

const LABEL: Readonly<Record<CodeContent["type"], string>> = { link: "Link to", wifi: "Wi-Fi network", email: "Email address", phone: "Phone number", contact: "Contact", product: "Product number", event: "Event", message: "Text message to", place: "Place on the map", text: "Text" };
const LOOKUP_MS = 10_000;

/** Follows a link's redirects and returns the address it ends at. */
async function finalAddress(url: string): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LOOKUP_MS);
  try {
    return (await fetch(url, { method: "HEAD", credentials: "omit", signal: abort.signal })).url || url;
  } catch {
    throw new Error("That site didn't answer. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

function CopyButton({ text, title = "Copy" }: { readonly text: string; readonly title?: string }): ReactNode {
  const [copied, setCopied] = useState(false);
  return <Button title={copied ? "Copied" : title} look="plain" icon={copied ? "check" : "copy"} onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))} />;
}

function LinkCode({ content }: { readonly content: Extract<CodeContent, { type: "link" }> }): ReactNode {
  const [found, setFound] = useState<string | null>(null);
  const { working, run } = useTask("We couldn't check that link");
  const end = found ? readCode({ value: found, format: "qr" }) : null;
  const shown = end?.type === "link" ? end : content;
  return (
    <>
      <Card style={styles.card}>
        <Txt kind="label">{found ? "This link ends at" : LABEL.link}</Txt>
        <Txt kind="title" selectable>{shown.site}</Txt>
        <Txt kind="detail" selectable>{shown.url}</Txt>
      </Card>
      {shown.warnings.map((warning) => <Notice key={warning} icon="warn" tone="warn">{warning}</Notice>)}
      {found ? null : <Button title="Check where it goes" look="plain" icon="search" busy={working} onPress={() => void run(async () => setFound(await finalAddress(content.url)))} />}
      {found ? null : <Txt kind="small">{"This asks the site for its final address without opening the page. The site can see that someone asked."}</Txt>}
      <Button title="Open link" icon="web" onPress={() => void WebBrowser.openBrowserAsync(shown.url)} />
      <CopyButton text={shown.url} title="Copy link" />
    </>
  );
}

function JoinButton({ network, password }: { readonly network: string; readonly password: string | null }): ReactNode {
  const { working, run } = useTask("We couldn't join that network");
  return <Button title="Join network" icon="web" busy={working} onPress={() => void run(() => joinWifi(network, password))} />;
}

const DAY = { weekday: "short", day: "numeric", month: "long", year: "numeric" } as const;
const TIME = { hour: "numeric", minute: "2-digit" } as const;

function EventCode({ event }: { readonly event: CalendarEvent }): ReactNode {
  const { working, run } = useTask("The event wasn't saved");
  const [saved, setSaved] = useState(false);
  const show = (at: number): string => new Date(at).toLocaleString(undefined, event.allDay ? DAY : { ...DAY, ...TIME });
  const isOneDay = !event.allDay && new Date(event.start).toDateString() === new Date(event.end).toDateString();
  const end = isOneDay ? new Date(event.end).toLocaleTimeString(undefined, TIME) : show(event.end);
  return (
    <>
      <Card style={styles.card}>
        <Txt kind="label">{LABEL.event}</Txt>
        <Txt kind="title" selectable>{event.title}</Txt>
        <Txt kind="detail">{event.end > event.start ? `${show(event.start)} to ${end}` : show(event.start)}</Txt>
        {event.place ? <Txt selectable>{event.place}</Txt> : null}
        {event.notes ? <Txt kind="small" selectable>{event.notes}</Txt> : null}
      </Card>
      {saved ? <Notice icon="check">Saved to your calendar.</Notice> : <Button title="Add to Calendar" icon="calendar" busy={working} onPress={() => void run(async () => setSaved(await addEvent(event)))} />}
    </>
  );
}

interface Action {
  readonly title: string;
  readonly url: string;
}

const ACTIONS: Readonly<Partial<Record<CodeContent["type"], (text: string, body: string) => Action>>> = {
  email: (text) => ({ title: "Write an email", url: `mailto:${text}` }),
  phone: (text) => ({ title: "Call", url: `tel:${text}` }),
  message: (text, body) => ({ title: "Write a message", url: `sms:${text}${body ? `&body=${encodeURIComponent(body)}` : ""}` }),
  place: (text) => ({ title: "Open in Maps", url: `https://maps.apple.com/?ll=${text}&q=${text}` }),
};

export function CodeCard({ code }: { readonly code: Code }): ReactNode {
  const content = readCode(code);
  if (content.type === "link") return <LinkCode content={content} />;
  if (content.type === "event") return <EventCode event={content.event} />;
  if (content.type === "wifi") {
    return (
      <>
        <Card style={styles.card}>
          <Txt kind="label">{LABEL.wifi}</Txt>
          <Txt kind="title" selectable>{content.network}</Txt>
          <Txt kind="detail" selectable>{content.password ? `Password: ${content.password}` : "No password"}</Txt>
        </Card>
        <JoinButton network={content.network} password={content.password || null} />
        {content.password ? <CopyButton text={content.password} title="Copy password" /> : <Notice icon="warn" tone="warn">{"This network has no password, so others nearby could see some of what you do on it."}</Notice>}
      </>
    );
  }
  if (content.type === "contact") {
    return (
      <>
        <Card style={styles.card}>
          <Txt kind="label">{LABEL.contact}</Txt>
          <Txt kind="title" selectable>{content.name}</Txt>
        </Card>
        <ContactButtons name={content.name} vcard={content.vcard} />
      </>
    );
  }
  const act = ACTIONS[content.type]?.(content.text, content.type === "message" ? content.body : "");
  return (
    <>
      <Card style={styles.card}>
        <Txt kind="label">{LABEL[content.type]}</Txt>
        <Txt kind="heading" selectable>{content.text}</Txt>
      </Card>
      {content.type === "message" && content.body ? <Card style={styles.card}><Txt selectable>{content.body}</Txt></Card> : null}
      {act ? <Button title={act.title} onPress={() => void Linking.openURL(act.url).catch(() => undefined)} /> : null}
      <CopyButton text={content.text} />
    </>
  );
}

const styles = StyleSheet.create({ card: { padding: 16, gap: 8 } });
