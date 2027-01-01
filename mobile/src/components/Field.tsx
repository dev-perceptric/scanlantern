import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./ui";

export type FieldRef = ComponentRef<typeof TextInput>;

interface FieldProps extends TextInputProps {
  readonly label: string;
  /** VoiceOver still reads the label. */
  readonly hideLabel?: boolean;
  readonly ref?: Ref<FieldRef>;
}

export function Field({ label, hideLabel = false, style, ...rest }: FieldProps): ReactNode {
  const { colors, dark } = useTheme();
  return (
    <View style={styles.wrap}>
      {hideLabel ? null : <Txt kind="label" accessible={false}>{label}</Txt>}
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
