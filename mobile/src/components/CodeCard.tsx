// What a code holds. Links never open on their own: you see the real site first.
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useState, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import { readCode, type CodeContent } from "@/lib/code";
import type { Code } from "@/lib/types";
import { useTask } from "@/lib/use-scan";
import { ContactButtons } from "./ContactCard";
import { Button, Card, Notice, Txt } from "./ui";

const LABEL: Readonly<Record<CodeContent["type"], string>> = { link: "Link to", wifi: "Wi-Fi network", email: "Email address", phone: "Phone number", contact: "Contact", product: "Product number", text: "Text" };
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

export function CodeCard({ code }: { readonly code: Code }): ReactNode {
  const content = readCode(code);
  if (content.type === "link") return <LinkCode content={content} />;
  if (content.type === "wifi") {
    return (
      <>
        <Card style={styles.card}>
          <Txt kind="label">{LABEL.wifi}</Txt>
          <Txt kind="title" selectable>{content.network}</Txt>
          <Txt kind="detail" selectable>{content.password ? `Password: ${content.password}` : "No password"}</Txt>
        </Card>
        {content.password ? <CopyButton text={content.password} title="Copy password" /> : null}
        <Txt kind="small">To join, open Settings on your iPhone, tap Wi-Fi, pick this network and paste the password.</Txt>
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
  const scheme = content.type === "email" ? "mailto:" : content.type === "phone" ? "tel:" : null;
  return (
    <>
      <Card style={styles.card}>
        <Txt kind="label">{LABEL[content.type]}</Txt>
        <Txt kind="heading" selectable>{content.text}</Txt>
      </Card>
      {scheme ? <Button title={content.type === "email" ? "Write an email" : "Call"} onPress={() => void Linking.openURL(`${scheme}${content.text}`).catch(() => undefined)} /> : null}
      <CopyButton text={content.text} />
    </>
  );
}

const styles = StyleSheet.create({ card: { padding: 16, gap: 8 } });
