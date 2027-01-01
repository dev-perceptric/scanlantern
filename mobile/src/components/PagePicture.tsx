import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import { fileUri } from "@/lib/disk";
import { useTheme } from "@/lib/theme";
import type { Page } from "@/lib/types";

/** A page as it will be shared, in its own shape. */
export function PagePicture({ page, label, width, children }: { readonly page: Page; readonly label: string; readonly width: number | "100%"; readonly children?: ReactNode }): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={[styles.sheet, { width, aspectRatio: page.width / page.height, borderColor: colors.lineStrong }]}>
      <Image source={{ uri: fileUri(page.picture) }} accessibilityLabel={label} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ sheet: { borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", backgroundColor: "#ffffff" } });
