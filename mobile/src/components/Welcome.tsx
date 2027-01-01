// What people see before their first scan: one made-up page being read under the lantern.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { Tray } from "./Paper";
import { RADIUS, Tag, Txt } from "./ui";

const LINES = ["62%", "88%", "80%", "91%", "46%"] as const;
const CORNERS = [
  { left: -12, top: -12, borderLeftWidth: 2, borderTopWidth: 2 },
  { right: -12, top: -12, borderRightWidth: 2, borderTopWidth: 2 },
  { left: -12, bottom: -12, borderLeftWidth: 2, borderBottomWidth: 2 },
  { right: -12, bottom: -12, borderRightWidth: 2, borderBottomWidth: 2 },
] as const;

export function Welcome(): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Txt kind="display">Scan your first page.</Txt>
      <Txt shade="text">{"Point the camera at a document, an ID, a receipt, a business card or a code. We'll work out what it is and tidy it up. Your scans stay on this iPhone unless you turn on iCloud sync."}</Txt>
      <Tray light={0.6} style={[styles.tray, { borderColor: colors.line }]}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.scene}>
          <View style={styles.page}>
            {CORNERS.map((corner, index) => <View key={index} style={[styles.corner, { borderColor: colors.accent }, corner]} />)}
            <Txt kind="heading" style={styles.ink} maxFontSizeMultiplier={1}>Lease</Txt>
            {LINES.map((width, index) => <View key={index} style={[styles.line, { width }]} />)}
            <View style={styles.hidden} />
          </View>
          <View style={styles.tags}>
            <Tag icon="document">Document</Tag>
            <Tag icon="check" lit>Text found</Tag>
            <Tag icon="mark">Number hidden</Tag>
          </View>
        </View>
      </Tray>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16, paddingTop: 28 },
  tray: { marginTop: 8, borderRadius: RADIUS, borderWidth: StyleSheet.hairlineWidth },
  scene: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: 30, rowGap: 28, paddingHorizontal: 16, paddingVertical: 36 },
  page: { width: 122, padding: 14, gap: 8, backgroundColor: "#ffffff", borderRadius: 6, shadowColor: "#222222", shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  ink: { color: "#222222" },
  line: { height: 4, borderRadius: 2, backgroundColor: "#dcd8d4" },
  hidden: { height: 11, width: "70%", backgroundColor: "#222222" },
  corner: { position: "absolute", width: 14, height: 14 },
  tags: { gap: 8 },
});
