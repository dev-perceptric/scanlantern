import type { ReactNode } from "react";
import Svg, { Path, Rect } from "react-native-svg";
import { useTheme } from "@/lib/theme";

/** The lantern mark, as on the web (src/components/ui.tsx). */
export function Lantern({ size = 56 }: { readonly size?: number }): ReactNode {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path d="M8.5 5.5a3.5 3.5 0 0 1 7 0" fill="none" stroke={colors.text} strokeWidth={1.8} strokeLinecap="round" />
      <Rect x={4.5} y={6.5} width={15} height={15} rx={4.5} fill={colors.lamp} />
      <Path d="M12 9.8c1.9 1.6 2.6 3 2.6 4.3a2.6 2.6 0 0 1-5.2 0c0-1.3.7-2.7 2.6-4.3Z" fill={colors.onLamp} />
    </Svg>
  );
}
