// List rows that show up on more than one screen.
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { STATUS_LABEL, SEVERITY_LABEL, scanProgress, scanWhen } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Finding, Scan } from "@/lib/types";
import { Icon, Row, SeverityBadge, Txt } from "./ui";

export function FindingRow({ finding }: { readonly finding: Finding }): ReactNode {
  const router = useRouter();
  const status = finding.status === "open" ? "" : ` ${STATUS_LABEL[finding.status]}.`;
  return (
    <Row label={`${SEVERITY_LABEL[finding.severity]}: ${finding.title}. ${finding.host}.${status}`} onPress={() => router.push(`/finding/${finding.id}`)}>
      <View style={styles.stack}>
        <SeverityBadge severity={finding.severity} />
        <Txt kind="strong">{finding.title}</Txt>
        <Txt kind="code" shade="label" numberOfLines={1}>{finding.host}</Txt>
      </View>
    </Row>
  );
}

const SCAN_ICON = { queued: "waiting", running: "scan", done: "done", failed: "failed", canceled: "skipped" } as const;
const SCAN_TONE = { queued: "info", running: "low", done: "ok", failed: "critical", canceled: "info" } as const;

export function ScanRow({ scan }: { readonly scan: Scan }): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  const progress = scanProgress(scan);
  const when = scanWhen(scan);
  return (
    <Row label={`Scan of ${scan.host}. ${progress}, ${when}`} onPress={() => router.push(`/scan/${scan.id}`)}>
      <View style={styles.line}>
        <Icon name={SCAN_ICON[scan.status]} size={20} color={colors.tone[SCAN_TONE[scan.status]]} />
        <View style={styles.fill}>
          <Txt kind="code" shade="title" numberOfLines={1}>{scan.host}</Txt>
          <Txt kind="small">{`${progress}, ${when}`}</Txt>
        </View>
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({ stack: { gap: 5 }, fill: { flex: 1 }, line: { flexDirection: "row", alignItems: "center", gap: 12 } });
