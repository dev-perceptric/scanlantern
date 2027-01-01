import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import type { ReactNode } from "react";
import { Platform, Share, StyleSheet, View } from "react-native";
import { CopyButton, FixSteps } from "@/components/FixSteps";
import { BarIcon } from "@/components/header";
import { DataScreen } from "@/components/Screen";
import { Button, Card, Notice, Row, Rows, SectionTitle, SeverityBadge, Txt } from "@/components/ui";
import { stepLabel, STATUS_LABEL, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { FindingDetail, FindingEvent, One } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { useStartScan } from "@/lib/use-start-scan";

const SCANNER_EVENTS: Readonly<Record<string, string>> = {
  auto_fixed: "A scan no longer saw this, so it was marked fixed.",
  reopened: "A scan saw this again, so it was reopened.",
  rule_accepted: "A risk rule accepted this.",
  rule_released: "A risk rule stopped covering this, so it was opened again.",
  rule_severity: "A risk rule changed the severity.",
};

const eventTitle = ({ kind, to, who }: FindingEvent): string => {
  if (SCANNER_EVENTS[kind]) return SCANNER_EVENTS[kind];
  const person = who ?? "Someone";
  return to ? `${person} marked this ${STATUS_LABEL[to].toLowerCase()}` : `${person} commented`;
};

/** References come from scanners, so only web links are opened. */
const isWebLink = (url: string): boolean => /^https?:\/\//i.test(url);

export default function FindingScreen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { canEdit } = useSession();
  const finding = useResource<One<FindingDetail>>(`/findings/${id}`);
  const { busy, start } = useStartScan();
  const url = finding.data?.data.url;
  const share = async (link: string): Promise<void> => {
    await Share.share(Platform.OS === "ios" ? { url: link } : { message: link }).catch(() => undefined);
  };

  return (
    <>
      <Stack.Screen options={{ headerRight: url ? () => <BarIcon icon="share" label="Share link" onPress={() => void share(url)} /> : undefined }} />
      <DataScreen resource={finding}>
        {({ data }) => (
          <>
            <View style={styles.top}>
              <View style={styles.badges}>
                <SeverityBadge severity={data.severity} />
                <Txt kind="label">{STATUS_LABEL[data.status]}</Txt>
              </View>
              <Txt kind="title" selectable>{data.title}</Txt>
              <Txt kind="code" shade="label" selectable>{data.host}</Txt>
            </View>
            {data.known_exploited ? <Notice icon="high" tone="critical">Attackers are using this flaw right now. Fix it first.</Notice> : null}

            <SectionTitle>Why it matters</SectionTitle>
            <Txt selectable>{data.summary || `The ${stepLabel(data.scanner).toLowerCase()} flagged this but didn't say more. The evidence below shows what it saw.`}</Txt>

            <SectionTitle>How to fix it</SectionTitle>
            <FixSteps fix={data.fix} />
            {data.can_rescan ? (
              canEdit ? <Button title="Rescan to check my fix" icon="scan" busy={busy} onPress={() => void start(data.target_id)} /> : null
            ) : (
              <Button title="Re-check on the web" icon="web" look="plain" onPress={() => void WebBrowser.openBrowserAsync(data.url)} />
            )}

            {data.evidence ? (
              <>
                <SectionTitle>What we saw</SectionTitle>
                <Card style={styles.evidence}>
                  <Txt kind="code" selectable style={styles.fill}>{data.evidence}</Txt>
                  <CopyButton text={data.evidence} label="Copy evidence" />
                </Card>
              </>
            ) : null}

            {data.cves.length ? (
              <>
                <SectionTitle>CVE numbers</SectionTitle>
                <Txt kind="code" selectable>{data.cves.join(", ")}</Txt>
              </>
            ) : null}

            {data.references.some(isWebLink) ? (
              <>
                <SectionTitle>Learn more</SectionTitle>
                <Rows items={data.references.filter(isWebLink)} keyOf={(link) => link} render={(link) => <Row label={`Open ${link}`} onPress={() => void WebBrowser.openBrowserAsync(link)}><Txt kind="small" shade="strong" numberOfLines={2}>{link.replace(/^https?:\/\//i, "")}</Txt></Row>} />
              </>
            ) : null}

            <SectionTitle>History</SectionTitle>
            {canEdit ? (
              <View style={styles.actions}>
                <Button title="Change status" look="plain" onPress={() => router.push(`/finding/${id}/status`)} style={styles.action} />
                <Button title="Add a comment" look="plain" onPress={() => router.push(`/finding/${id}/comment`)} style={styles.action} />
              </View>
            ) : null}
            <Rows
              items={[...data.history, { kind: "found", from: null, to: null, note: null, who: null, at: data.first_seen_at }]}
              keyOf={(event) => `${event.kind}${event.at}`}
              render={(event) => (
                <Row>
                  <Txt kind="small" shade="title">{event.kind === "found" ? "First found" : eventTitle(event)}</Txt>
                  {event.note ? <Txt selectable>{event.note}</Txt> : null}
                  <Txt kind="small" shade="label">{timeAgo(event.at)}</Txt>
                </Row>
              )}
            />
          </>
        )}
      </DataScreen>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { gap: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 },
  evidence: { flexDirection: "row", padding: 14, paddingRight: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  action: { flexGrow: 1, flexBasis: 150 },
});
