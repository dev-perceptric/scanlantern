import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { Icon, TOUCH, Txt, type IconName } from "./ui";

interface ToolProps {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** Lit when this was already used on the page. */
  readonly on?: boolean;
}

/** One button in a row of tools under a page. */
export function Tool({ icon, label, onPress, disabled = false, on = false }: ToolProps): ReactNode {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: on }} disabled={disabled} onPress={onPress} style={[styles.tool, disabled && styles.off]}>
      <View style={[styles.icon, on && { backgroundColor: colors.lamp }]}>
        <Icon name={icon} size={21} color={on ? colors.onLamp : colors.title} />
      </View>
      <Txt kind="label" shade="title" numberOfLines={1} maxFontSizeMultiplier={1.4}>{label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  off: { opacity: 0.35 },
  icon: { width: 44, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  tool: { minWidth: 70, minHeight: TOUCH + 16, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 4 },
});
