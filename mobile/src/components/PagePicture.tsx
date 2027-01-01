import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import { fileUri } from "@/lib/disk";
import type { Page } from "@/lib/types";

interface PagePictureProps {
  readonly page: Page;
  readonly label: string;
  readonly width: number | "100%";
  readonly children?: ReactNode;
}

/** A page as it will be shared, in its own shape, lying on the tray like a sheet of paper. */
export function PagePicture({ page, label, width, children }: PagePictureProps): ReactNode {
  return (
    <View style={[styles.sheet, { width, aspectRatio: page.width / page.height }]}>
      <View style={styles.cut}>
        <Image source={{ uri: fileUri(page.picture) }} accessibilityLabel={label} style={StyleSheet.absoluteFill} resizeMode="stretch" />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { borderRadius: 3, backgroundColor: "#ffffff", shadowColor: "#130f0c", shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  // The cut is a layer of its own, because cutting the corners would also cut off the shadow.
  cut: { ...StyleSheet.absoluteFill, borderRadius: 3, overflow: "hidden" },
});
