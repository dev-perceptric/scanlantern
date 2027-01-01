import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./ui";

export type FieldRef = ComponentRef<typeof TextInput>;

export function Field({ label, style, ...rest }: TextInputProps & { readonly label: string; readonly ref?: Ref<FieldRef> }): ReactNode {
  const { colors, dark } = useTheme();
  return (
    <View style={styles.wrap}>
      <Txt kind="label" accessible={false}>{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        keyboardAppearance={dark ? "dark" : "light"}
        placeholderTextColor={colors.label}
        selectionColor={colors.lampInk}
        {...rest}
        style={[styles.input, { backgroundColor: colors.card, borderColor: colors.lineStrong, color: colors.title }, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontFamily: "DINish-Regular", fontSize: 17 },
});
