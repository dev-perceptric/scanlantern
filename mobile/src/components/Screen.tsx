import type { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { clockTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import type { Resource } from "@/lib/use-resource";
import { Button, Empty, GAP, Notice, Skeleton } from "./ui";

interface ScreenProps {
  readonly children: ReactNode;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
  /** Stays at the bottom while the rest scrolls. */
  readonly footer?: ReactNode;
}

export function Screen({ children, refreshing = false, onRefresh, footer }: ScreenProps): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <ScrollView
        style={styles.fill}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.label} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/** Notices that belong on top of every screen with data: a suspended workspace, no connection, or a failed refresh. */
export function Notices({ at, error }: { readonly at: number | null; readonly error: string | null }): ReactNode {
  const { online, workspace } = useSession();
  const updated = at ? ` Last updated ${clockTime(at)}.` : "";
  return (
    <>
      {workspace?.suspended ? (
        <Notice icon="critical" tone="critical">{`ScanLantern suspended this workspace${workspace.suspended_reason ? `: ${workspace.suspended_reason.replace(/\.$/, "")}` : ""}. Scans are off. Email support@scanlantern.com to sort it out.`}</Notice>
      ) : null}
      {online ? null : <Notice icon="offline" tone="medium">{`You're offline.${updated}`}</Notice>}
      {online && error ? <Notice icon="medium" tone="medium">{`${error}${updated}`}</Notice> : null}
    </>
  );
}

/** A screen that shows one answer from the server, and covers loading, errors and no connection. */
export function DataScreen<T>({ resource, children, footer }: { readonly resource: Resource<T>; readonly children: (data: T) => ReactNode; readonly footer?: (data: T) => ReactNode }): ReactNode {
  const { data, at, error, refresh, refreshing } = resource;
  if (data === null) {
    return (
      <Screen>
        {error ? (
          <Empty icon="medium" title="This didn't load" action={<Button title="Try again" look="plain" busy={refreshing} onPress={() => void refresh()} />}>{error}</Empty>
        ) : (
          <Skeleton />
        )}
      </Screen>
    );
  }
  return (
    <Screen refreshing={refreshing} onRefresh={() => void refresh()} footer={footer?.(data)}>
      <Notices at={at} error={error} />
      {children(data)}
    </Screen>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, content: { padding: GAP, paddingBottom: 40, gap: GAP } });
