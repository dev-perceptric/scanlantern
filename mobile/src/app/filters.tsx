import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Icon, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { SEVERITY_LABEL, STATUS_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { SEVERITIES, STATUSES, type Target } from "@/lib/types";
import { useResource } from "@/lib/use-resource";

interface Choice {
  readonly key: string;
  readonly label: string;
  readonly on: boolean;
  readonly pick: () => void;
}

function Choices({ title, items }: { readonly title: string; readonly items: readonly Choice[] }): ReactNode {
  const { colors } = useTheme();
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <Rows
        items={items}
        keyOf={(item) => item.key}
        render={(item) => (
          <Row chevron={false} label={item.label} selected={item.on} onPress={item.pick} right={item.on ? <Icon name="check" color={colors.lampInk} /> : null}>
            <Txt shade="title">{item.label}</Txt>
          </Row>
        )}
      />
    </>
  );
}

export default function Filters(): ReactNode {
  const { filters, setFilters } = useSession();
  const router = useRouter();
  const targets = useResource<{ readonly data: readonly Target[] }>("/targets").data?.data ?? [];
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <BarText title="Done" strong onPress={() => router.back()} /> }} />
      <Screen>
        <Choices title="Status" items={STATUSES.map((status) => ({ key: status, label: STATUS_LABEL[status], on: filters.status === status, pick: () => setFilters({ status }) }))} />
        <Choices
          title="Severity"
          items={[
            { key: "any", label: "Any severity", on: filters.severity === null, pick: () => setFilters({ severity: null }) },
            ...SEVERITIES.map((severity) => ({ key: severity, label: SEVERITY_LABEL[severity], on: filters.severity === severity, pick: () => setFilters({ severity }) })),
          ]}
        />
        <Choices
          title="Target"
          items={[
            { key: "all", label: "All targets", on: filters.target === null, pick: () => setFilters({ target: null }) },
            ...targets.map(({ id, host }) => ({ key: id, label: host, on: filters.target?.id === id, pick: () => setFilters({ target: { id, host } }) })),
          ]}
        />
      </Screen>
    </>
  );
}
