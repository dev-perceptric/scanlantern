import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { BarText } from "@/components/header";
import { Field } from "@/components/Field";
import { scoreTone } from "@/components/Score";
import { Notices, Screen } from "@/components/Screen";
import { Empty, Icon, Row, Rows, Skeleton, Txt } from "@/components/ui";
import { ROLE_LABEL, worstLine } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import type { Workspace } from "@/lib/types";

const SEARCH_ABOVE = 10;

const details = (item: Workspace): string => [item.suspended ? "Suspended" : worstLine(item), item.parent_name ? `Client of ${item.parent_name}` : ROLE_LABEL[item.role]].join(" · ");

export default function Workspaces(): ReactNode {
  const { me, meError, workspace, pickWorkspace, refreshMe } = useSession();
  const { colors } = useTheme();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const all = me?.workspaces ?? [];
  const wanted = search.trim().toLowerCase();
  const shown = wanted ? all.filter((item) => `${item.name} ${item.parent_name ?? ""}`.toLowerCase().includes(wanted)) : all;

  const refresh = async (): Promise<void> => {
    setRefreshing(true);
    await refreshMe();
    setRefreshing(false);
  };
  const pick = (id: string): void => {
    pickWorkspace(id);
    router.dismissTo("/");
  };

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Close" onPress={() => router.back()} /> }} />
      <Screen refreshing={refreshing} onRefresh={() => void refresh()}>
        <Notices at={null} error={meError} />
        {all.length > SEARCH_ABOVE ? <Field label="Find a workspace" value={search} onChangeText={setSearch} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" /> : null}
        {me === null && !meError ? <Skeleton /> : null}
        {shown.length ? (
          <Rows
            items={shown}
            keyOf={(item) => item.id}
            render={(item) => (
              <Row chevron={false} label={`${item.name}. ${item.score === null ? "" : `Score ${item.score}. `}${details(item)}`} selected={item.id === workspace?.id} onPress={() => pick(item.id)} right={item.score === null ? null : <Txt kind="heading" shade={scoreTone(item.score)}>{item.score}</Txt>}>
                <Txt kind="strong">{item.name}{item.id === workspace?.id ? "  " : ""}{item.id === workspace?.id ? <Icon name="check" size={14} color={colors.lampInk} /> : null}</Txt>
                <Txt kind="small">{details(item)}</Txt>
              </Row>
            )}
          />
        ) : me && wanted ? (
          <Empty icon="info" title="Nothing matches">Try a shorter name.</Empty>
        ) : null}
      </Screen>
    </>
  );
}
