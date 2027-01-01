import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { EDGE, GAP } from "./ui";

export function Screen({ children, footer }: { readonly children: ReactNode; readonly footer?: ReactNode }): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: colors.ground }]}>
      <ScrollView style={styles.fill} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content}>
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, content: { padding: EDGE, paddingBottom: 40, gap: GAP } });
