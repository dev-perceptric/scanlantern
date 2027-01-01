import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { DataScreen } from "@/components/Screen";
import { Button, Icon, Notice, Row, Rows, SectionTitle, Txt, type IconName } from "@/components/ui";
import { scanActive, scanProgress, scanWhen, stepLabel } from "@/lib/format";
import { useTheme, type Tone } from "@/lib/theme";
import type { One, Scan, ScanStep } from "@/lib/types";
import { useResource } from "@/lib/use-resource";

const POLL_MS = 5_000;

const STEP_LOOK: Readonly<Record<ScanStep["status"], { readonly icon: IconName; readonly tone: Tone; readonly text: string }>> = {
  pending: { icon: "waiting", tone: "info", text: "Waiting" },
  running: { icon: "scan", tone: "low", text: "Running" },
  done: { icon: "done", tone: "ok", text: "Done" },
  failed: { icon: "failed", tone: "critical", text: "Failed" },
  skipped: { icon: "skipped", tone: "info", text: "Skipped" },
};

const stepText = ({ status, found, note }: ScanStep): string => {
  if (note) return `${STEP_LOOK[status].text}. ${note}`;
  if (status === "done" && found !== null) return found ? `Done, ${found} found` : "Done, nothing found";
  return STEP_LOOK[status].text;
};

function Step({ step }: { readonly step: ScanStep }): ReactNode {
  const { colors } = useTheme();
  const look = STEP_LOOK[step.status];
  return (
    <Row>
      <View accessible accessibilityLabel={`${stepLabel(step.scanner)}: ${stepText(step)}`} style={styles.step}>
        {step.status === "running" ? <ActivityIndicator color={colors.lampInk} style={styles.icon} /> : <View style={styles.icon}><Icon name={look.icon} size={20} color={colors.tone[look.tone]} /></View>}
        <View style={styles.fill}>
          <Txt kind="strong">{stepLabel(step.scanner)}</Txt>
          <Txt kind="small">{stepText(step)}</Txt>
        </View>
      </View>
    </Row>
  );
}

export default function ScanScreen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const scan = useResource<One<Scan>>(`/scans/${id}`, { pollMs: POLL_MS, while: ({ data }) => scanActive(data) });
  return (
    <DataScreen resource={scan}>
      {({ data }) => (
        <>
          <View style={styles.top}>
            <Txt kind="title" selectable>{data.host}</Txt>
            <Txt accessibilityLiveRegion="polite">{`${scanProgress(data)}, ${scanWhen(data)}.`}</Txt>
          </View>
          {data.error ? <Notice icon="failed" tone="critical">{data.error}</Notice> : null}
          {scanActive(data) ? <Notice>{"You can close the app. The scan keeps running on our side."}</Notice> : null}
          {data.steps.length ? (
            <>
              <SectionTitle>Checks</SectionTitle>
              <Rows items={data.steps} keyOf={(step) => step.scanner} render={(step) => <Step step={step} />} />
            </>
          ) : null}
          <Button title="Open target" look="plain" onPress={() => router.dismissTo(`/target/${data.target_id}`)} />
        </>
      )}
    </DataScreen>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, top: { gap: 4 }, step: { flexDirection: "row", alignItems: "center", gap: 12 }, icon: { width: 22, alignItems: "center" } });
