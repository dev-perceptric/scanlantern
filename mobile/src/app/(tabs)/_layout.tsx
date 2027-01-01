import { NativeTabs } from "expo-router/native-tabs";
import type { ReactNode } from "react";
import { useTheme } from "@/lib/theme";

export default function TabsLayout(): ReactNode {
  const { colors } = useTheme();
  return (
    <NativeTabs tintColor={colors.lampInk}>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="findings">
        <NativeTabs.Trigger.Label>Findings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "exclamationmark.shield", selected: "exclamationmark.shield.fill" }} md="shield" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="targets">
        <NativeTabs.Trigger.Label>Targets</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="globe" md="language" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
