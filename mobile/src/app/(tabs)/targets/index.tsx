import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { DataScreen } from "@/components/Screen";
import { Empty, Row, Rows, Txt } from "@/components/ui";
import { timeAgo, worstLine } from "@/lib/format";
import type { Target } from "@/lib/types";
import { useResource } from "@/lib/use-resource";

const summary = (target: Target): string => {
  if (!target.verified) return "Not verified yet";
  if (!target.last_scan_at) return "Not scanned yet";
  return `${worstLine({ score: 0, open_findings: target.open_findings })}, scanned ${timeAgo(target.last_scan_at).toLowerCase()}`;
};

export default function TargetsScreen(): ReactNode {
  const router = useRouter();
  const targets = useResource<{ readonly data: readonly Target[] }>("/targets");
  return (
    <DataScreen resource={targets}>
      {({ data }) =>
        data.length ? (
          <Rows
            items={data}
            keyOf={(target) => target.id}
            render={(target) => (
              <Row label={`${target.host}. ${target.grade ? `Grade ${target.grade}. ` : ""}${summary(target)}`} onPress={() => router.push(`/target/${target.id}`)} right={target.grade ? <Txt kind="heading">{target.grade}</Txt> : null}>
                <Txt kind="code" shade="title" numberOfLines={1}>{target.host}</Txt>
                <Txt kind="small">{summary(target)}</Txt>
              </Row>
            )}
          />
        ) : (
          <Empty icon="target" title="No targets yet">{"Add a website or server at scanlantern.com. It shows up here as soon as it's there."}</Empty>
        )
      }
    </DataScreen>
  );
}
