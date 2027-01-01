import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet } from "react-native";
import { useTheme } from "@/lib/theme";
import { EDGE, Icon, TOUCH, Txt, type IconName } from "./ui";

export interface Chip {
  readonly label: string;
  readonly on: boolean;
  readonly icon?: IconName;
  readonly pick: () => void;
}

/** A row of small choices that scrolls sideways. */
export function Chips({ chips, inset = false }: { readonly chips: readonly Chip[]; /** True next to other fields, where it keeps inside the edge. */ readonly inset?: boolean }): ReactNode {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={inset ? undefined : styles.wide} contentContainerStyle={[styles.row, !inset && styles.pad]}>
      {chips.map(({ label, on, icon, pick }) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={icon === "lock" ? `${label}, locked` : label} accessibilityState={{ selected: on }} onPress={pick} style={[styles.chip, { backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.lineStrong }]}>
          {icon ? <Icon name={icon} size={13} color={on ? colors.onAction : colors.text} /> : null}
          <Txt kind="label" shade={on ? "onAction" : "title"}>{label}</Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wide: { marginHorizontal: -EDGE },
  pad: { paddingHorizontal: EDGE },
  row: { gap: 8 },
  chip: { minHeight: TOUCH, paddingHorizontal: 16, borderRadius: TOUCH / 2, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 6 },
});
