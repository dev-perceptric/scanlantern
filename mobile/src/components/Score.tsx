// The health score in a ring, with the lantern's glow behind it. Used once, on Home.
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useTheme, type Tone } from "@/lib/theme";
import { Txt } from "./ui";

const SIZE = 176;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const MAX_SCORE = 100;
const GOOD_MIN = 90;
const FAIR_MIN = 70;
const POOR_MIN = 40;
/** The number sits inside a fixed ring, so it may grow only this much with the text size setting. */
const MAX_GROWTH = 1.3;
const GLOW_HEIGHT = 300;

/** The same bands as src/lib/health.ts on the server. */
export function scoreTone(score: number | null): Tone {
  if (score === null) return "info";
  if (score >= GOOD_MIN) return "ok";
  if (score >= FAIR_MIN) return "medium";
  return score >= POOR_MIN ? "high" : "critical";
}

export function Score({ score, band }: { readonly score: number | null; readonly band: string | null }): ReactNode {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const tone = scoreTone(score);
  return (
    <View accessible accessibilityLabel={score === null ? "No health score yet" : `Health score ${score} out of ${MAX_SCORE}. ${band ?? ""}`} style={styles.wrap}>
      <Svg width={width} height={GLOW_HEIGHT} style={styles.glow}>
        <Defs>
          <RadialGradient id="lamp" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={colors.lamp} stopOpacity={colors.glow * 1.6} />
            <Stop offset="1" stopColor={colors.lamp} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={GLOW_HEIGHT} fill="url(#lamp)" />
      </Svg>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={colors.lineStrong} strokeWidth={STROKE} fill={colors.ground} />
        {score ? (
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={colors.fill[tone]} strokeWidth={STROKE} strokeLinecap="round" fill="none" strokeDasharray={`${(LENGTH * score) / MAX_SCORE} ${LENGTH}`} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />
        ) : null}
      </Svg>
      <View style={styles.middle}>
        <Txt kind="title" maxFontSizeMultiplier={MAX_GROWTH} style={styles.number}>{score ?? "–"}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", height: SIZE },
  glow: { position: "absolute", top: (SIZE - GLOW_HEIGHT) / 2 },
  middle: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: "DINish-ExtraBold", fontSize: 60, lineHeight: 66, letterSpacing: -2 },
});
