import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import type { ReactNode } from "react";
import { View } from "react-native";
import { ScanRow } from "@/components/rows";
import { DataScreen } from "@/components/Screen";
import { Button, Card, Divider, Notice, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { SEVERITY_LABEL, scheduleLabel, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { SEVERITIES, type One, type Scan, type Target } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { useStartScan } from "@/lib/use-start-scan";

const RECENT_SCANS = 10;

function Fact({ label, value }: { readonly label: string; readonly value: string }): ReactNode {
  return (
    <Row>
      <View accessible accessibilityLabel={`${label}: ${value}`}>
        <Txt kind="label">{label}</Txt>
        <Txt shade="title">{value}</Txt>
      </View>
    </Row>
  );
}

const openLine = (target: Target): string => SEVERITIES.filter((severity) => target.open_findings[severity]).map((severity) => `${target.open_findings[severity]} ${SEVERITY_LABEL[severity].toLowerCase()}`).join(", ") || "None";

export default function TargetScreen(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { canEdit, setFilters } = useSession();
  const target = useResource<One<Target>>(`/targets/${id}`);
  const scans = useResource<{ readonly data: readonly Scan[] }>(`/scans?target_id=${id}&limit=${RECENT_SCANS}`);
  const { busy, start } = useStartScan();

  const showFindings = (data: Target): void => {
    setFilters({ status: "open", severity: null, target: { id: data.id, host: data.host } });
    router.dismissTo("/findings");
  };

  return (
    <DataScreen resource={target}>
      {({ data }) => (
        <>
          <Txt kind="title" selectable>{data.host}</Txt>
          {data.verified ? (
            canEdit ? <Button title="Scan now" icon="scan" busy={busy} onPress={() => void start(data.id)} /> : null
          ) : (
            <>
              <Notice icon="medium" tone="medium">{"We need to know this target is yours before we scan it. Verify it at scanlantern.com."}</Notice>
              <Button title="Verify on the web" look="plain" icon="web" onPress={() => void WebBrowser.openBrowserAsync(data.url)} />
            </>
          )}
          <Card>
            {data.grade ? (
              <>
                <Fact label="Grade" value={data.grade} />
                <Divider />
              </>
            ) : null}
            <Fact label="Open findings" value={openLine(data)} />
            <Divider />
            <Fact label="Scheduled scans" value={scheduleLabel(data.schedule)} />
            {data.next_scan_at ? (
              <>
                <Divider />
                <Fact label="Next scan" value={new Date(data.next_scan_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} />
              </>
            ) : null}
            <Divider />
            <Fact label="Last scan" value={timeAgo(data.last_scan_at)} />
          </Card>
          <Button title="Show open findings" look="plain" onPress={() => showFindings(data)} />
          {scans.data?.data.length ? (
            <>
              <SectionTitle>Recent scans</SectionTitle>
              <Rows items={scans.data.data} keyOf={(scan) => scan.id} render={(scan) => <ScanRow scan={scan} />} />
            </>
          ) : null}
        </>
      )}
    </DataScreen>
  );
}
