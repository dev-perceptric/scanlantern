// Navigation bar looks and buttons.
import { Stack, useRouter } from "expo-router";
import type { ComponentProps, ReactNode } from "react";
import { Platform, Pressable, StyleSheet } from "react-native";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { Icon, TOUCH, Txt, type IconName } from "./ui";

type StackOptions = Exclude<ComponentProps<typeof Stack>["screenOptions"], undefined | ((...args: never[]) => unknown)>;
const BAR_TEXT_GROWTH = 1.3;
const NAME_WIDTH = 220;

export function useBarOptions(): StackOptions {
  const { colors } = useTheme();
  return {
    headerStyle: { backgroundColor: colors.ground },
    headerLargeStyle: { backgroundColor: colors.ground },
    headerTitleStyle: { fontFamily: "DINish-Bold", color: colors.title },
    headerLargeTitleStyle: { fontFamily: "DINish-ExtraBold", color: colors.title },
    headerTintColor: colors.lampInk,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal",
    contentStyle: { backgroundColor: colors.ground },
  };
}

export function BarIcon({ icon, label, onPress }: { readonly icon: IconName; readonly label: string; readonly onPress: () => void }): ReactNode {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={styles.icon}>
      <Icon name={icon} size={21} color={colors.lampInk} />
    </Pressable>
  );
}

export function BarText({ title, onPress, strong = false, disabled = false }: { readonly title: string; readonly onPress: () => void; readonly strong?: boolean; readonly disabled?: boolean }): ReactNode {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} hitSlop={8} onPress={onPress} style={[styles.text, disabled && styles.off]}>
      <Txt kind={strong ? "strong" : "body"} shade="lampInk" maxFontSizeMultiplier={BAR_TEXT_GROWTH}>{title}</Txt>
    </Pressable>
  );
}

/** The picked workspace, on top of every tab. Tapping it opens the list. */
export function WorkspaceButton(): ReactNode {
  const { workspace } = useSession();
  const { colors } = useTheme();
  const router = useRouter();
  if (!workspace) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Workspace: ${workspace.name}`} accessibilityHint="Switches to another workspace" hitSlop={8} onPress={() => router.push("/workspaces")} style={styles.workspace}>
      <Txt kind="strong" shade="lampInk" numberOfLines={1} maxFontSizeMultiplier={BAR_TEXT_GROWTH} style={styles.name}>{workspace.name}</Txt>
      <Icon name="down" size={12} color={colors.lampInk} />
    </Pressable>
  );
}

/** One tab's stack: a large title that shrinks on scroll, with the workspace on the left. */
export function TabStack({ title, right }: { readonly title: string; readonly right?: () => ReactNode }): ReactNode {
  const bar = useBarOptions();
  return (
    <Stack screenOptions={bar}>
      <Stack.Screen name="index" options={{ title, headerLargeTitleEnabled: true, headerLeft: () => <WorkspaceButton />, headerRight: right }} />
    </Stack>
  );
}

const styles = StyleSheet.create({
  icon: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  text: { minHeight: TOUCH, paddingHorizontal: Platform.OS === "web" ? 16 : 6, justifyContent: "center" },
  off: { opacity: 0.4 },
  workspace: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, paddingHorizontal: Platform.OS === "web" ? 16 : 6 },
  name: { maxWidth: NAME_WIDTH },
});
