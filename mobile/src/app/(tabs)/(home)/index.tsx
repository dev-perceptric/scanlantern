import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { FindingRow, ScanRow } from "@/components/rows";
import { Score } from "@/components/Score";
import { DataScreen, Screen } from "@/components/Screen";
import { Button, Empty, Rows, SectionTitle, Skeleton, Txt } from "@/components/ui";
import { changeText, scanActive } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Home } from "@/lib/types";
import { useResource } from "@/lib/use-resource";

const POLL_MS = 15_000;

export default function HomeScreen(): ReactNode {
  const { me, meError, workspace, refreshMe } = useSession();
  const router = useRouter();
  const home = useResource<Home>("/home", { pollMs: POLL_MS, while: ({ latest_scan: scan }) => scan !== null && scanActive(scan) });

  if (!workspace) {
    return (
      <Screen>
        {me ? (
          <Empty icon="info" title="No workspace yet">{"Your account isn't part of a workspace. Log in at scanlantern.com to set one up."}</Empty>
        ) : meError ? (
          <Empty icon="medium" title="This didn't load" action={<Button title="Try again" look="plain" onPress={() => void refreshMe()} />}>{meError}</Empty>
        ) : (
          <Skeleton />
        )}
      </Screen>
    );
  }

  return (
    <DataScreen resource={home}>
      {({ workspace: health, change_30d: change, top_findings: top, latest_scan: scan, target_count: targets }) => (
        <>
          <View style={styles.top}>
            <Score score={health.score} band={health.band} />
            <Txt kind="heading">{health.score === null ? "Not scanned yet" : health.band}</Txt>
            {changeText(change) ? <Txt kind="small">{changeText(change)}</Txt> : null}
          </View>
          {targets === 0 ? (
            <Empty icon="target" title="No targets yet">{"Add a website or server at scanlantern.com. It shows up here as soon as it's there."}</Empty>
          ) : health.score === null ? (
            <Empty icon="scan" title="Run your first scan" action={<Button title="See targets" look="plain" onPress={() => router.navigate("/targets")} />}>{"Open a target and start a scan. You'll get a score once it finishes."}</Empty>
          ) : top.length ? (
            <>
              <SectionTitle>Fix these first</SectionTitle>
              <Rows items={top} keyOf={(finding) => finding.id} render={(finding) => <FindingRow finding={finding} />} />
            </>
          ) : (
            <Empty icon="done" title="No open problems found">{"The last scans didn't find anything that needs a fix."}</Empty>
          )}
          {scan ? (
            <>
              <SectionTitle>Latest scan</SectionTitle>
              <Rows items={[scan]} keyOf={(item) => item.id} render={(item) => <ScanRow scan={item} />} />
            </>
          ) : null}
        </>
      )}
    </DataScreen>
  );
}

const styles = StyleSheet.create({ top: { alignItems: "center", gap: 6, paddingTop: 12, paddingBottom: 12 } });
