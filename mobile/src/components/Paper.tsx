// The drawn backgrounds: a dotted tray that pages lie on, and light made of small plus signs.
import { useId, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
import { useTheme } from "@/lib/theme";
import { EDGE } from "./ui";

const DOT_STEP = 9;
const SPARK_STEP = 9;
const SPARK_ARM = 2;

/** The same scattered-looking number for the same spot, so the pattern never flickers. */
function scatter(x: number, y: number): number {
  const wave = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}

/** Plus signs that start thin at the top and grow dense at the bottom. */
function sparkPath(width: number, height: number): string {
  const parts: string[] = [];
  for (let y = SPARK_STEP; y < height; y += SPARK_STEP) {
    const share = (y / height) ** 2.2 * 0.72;
    for (let x = SPARK_STEP / 2; x < width; x += SPARK_STEP) {
      if (scatter(x, y) < share) parts.push(`M${x - SPARK_ARM} ${y}h${SPARK_ARM * 2}M${x} ${y - SPARK_ARM}v${SPARK_ARM * 2}`);
    }
  }
  return parts.join("");
}

interface TrayProps {
  readonly children?: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  /** How much of the height the light fills, from 0 to 1. */
  readonly light?: number;
  readonly tint?: string;
}

export function Tray({ children, style, light = 0, tint }: TrayProps): ReactNode {
  const { colors } = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Each drawing needs its own name, or they borrow the dots of a hidden screen.
  const dots = `dots${useId().replace(/\W/g, "")}`;
  const lit = size.height * light;
  return (
    <View style={[{ backgroundColor: tint ?? colors.tray, overflow: "hidden" }, style]} onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={dots} width={DOT_STEP} height={DOT_STEP} patternUnits="userSpaceOnUse">
              <Circle cx={DOT_STEP / 2} cy={DOT_STEP / 2} r={0.7} fill={tint ? colors.lineStrong : colors.dot} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${dots})`} />
          {lit ? <Path d={sparkPath(size.width, lit)} transform={`translate(0 ${size.height - lit})`} stroke={colors.action} strokeWidth={1} /> : null}
        </Svg>
      </View>
      {children}
    </View>
  );
}

const CROSS = 11;

/** A thin line across the screen with a small cross near each end. */
export function Rule({ inset = EDGE }: { readonly inset?: number }): ReactNode {
  const { colors } = useTheme();
  const cross = (side: ViewStyle): ReactNode => (
    <View style={[styles.cross, side]}>
      <View style={[styles.across, { backgroundColor: colors.accent }]} />
      <View style={[styles.down, { backgroundColor: colors.accent }]} />
    </View>
  );
  return (
    <View style={[styles.rule, { backgroundColor: colors.line }]} pointerEvents="none">
      {cross({ left: inset - CROSS / 2 })}
      {cross({ right: inset - CROSS / 2 })}
    </View>
  );
}

const styles = StyleSheet.create({
  rule: { height: 1, zIndex: 1 },
  cross: { position: "absolute", top: (1 - CROSS) / 2, width: CROSS, height: CROSS },
  across: { position: "absolute", left: 0, right: 0, top: (CROSS - 1) / 2, height: 1 },
  down: { position: "absolute", top: 0, bottom: 0, left: (CROSS - 1) / 2, width: 1 },
});
