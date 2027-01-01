// The app's building blocks, in the brand's type and colors. Text follows the person's text size setting.
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import { SEVERITY_LABEL } from "@/lib/format";
import { useTheme, type Palette, type Tone } from "@/lib/theme";
import type { Severity } from "@/lib/types";

export const FONTS = {
  "DINish-Regular": require("../../assets/fonts/DINishWide-Regular.ttf"),
  "DINish-SemiBold": require("../../assets/fonts/DINishWide-SemiBold.ttf"),
  "DINish-Bold": require("../../assets/fonts/DINishWide-Bold.ttf"),
  "DINish-ExtraBold": require("../../assets/fonts/DINishWide-ExtraBold.ttf"),
  "Ioskeley-Regular": require("../../assets/fonts/IoskeleyMono-Regular.ttf"),
  "Ioskeley-SemiBold": require("../../assets/fonts/IoskeleyMono-SemiBold.ttf"),
} as const;

export const TOUCH = 44;
export const GAP = 16;
const RADIUS = 14;

const TYPE = {
  title: { fontFamily: "DINish-Bold", fontSize: 26, lineHeight: 31, letterSpacing: -0.4 },
  heading: { fontFamily: "DINish-Bold", fontSize: 20, lineHeight: 25, letterSpacing: -0.2 },
  body: { fontFamily: "DINish-Regular", fontSize: 16, lineHeight: 24 },
  strong: { fontFamily: "DINish-SemiBold", fontSize: 16, lineHeight: 22 },
  small: { fontFamily: "DINish-Regular", fontSize: 14, lineHeight: 20 },
  label: { fontFamily: "DINish-SemiBold", fontSize: 13, lineHeight: 18 },
  code: { fontFamily: "Ioskeley-Regular", fontSize: 13, lineHeight: 20 },
} satisfies Readonly<Record<string, TextStyle>>;

type Kind = keyof typeof TYPE;
type Shade = "title" | "strong" | "text" | "label" | "lampInk" | "onLamp" | Tone;

const TONES: readonly string[] = ["critical", "high", "medium", "low", "info", "ok"];
const isTone = (shade: Shade): shade is Tone => TONES.includes(shade);
const shadeOf = (colors: Palette, shade: Shade): string => (isTone(shade) ? colors.tone[shade] : colors[shade]);

const DEFAULT_SHADE: Readonly<Record<Kind, Shade>> = { title: "title", heading: "title", body: "text", strong: "title", small: "text", label: "label", code: "strong" };

interface TxtProps extends Omit<TextProps, "style"> {
  readonly kind?: Kind;
  readonly shade?: Shade;
  readonly style?: StyleProp<TextStyle>;
}

export function Txt({ kind = "body", shade, style, ...rest }: TxtProps): ReactNode {
  const { colors } = useTheme();
  const heading = kind === "title" || kind === "heading";
  return <Text accessibilityRole={heading ? "header" : undefined} {...rest} style={[TYPE[kind], { color: shadeOf(colors, shade ?? DEFAULT_SHADE[kind]) }, style]} />;
}

/** SF Symbols on iPhone. The second name is the look-alike used when previewing in a browser. */
const ICONS = {
  chevron: ["chevron.right", "chevron_right"],
  down: ["chevron.down", "keyboard_arrow_down"],
  up: ["chevron.up", "keyboard_arrow_up"],
  settings: ["gearshape", "settings"],
  critical: ["exclamationmark.octagon.fill", "dangerous"],
  high: ["exclamationmark.triangle.fill", "warning"],
  medium: ["exclamationmark.circle.fill", "error"],
  low: ["info.circle.fill", "info"],
  info: ["info.circle", "info"],
  done: ["checkmark.circle.fill", "check_circle"],
  failed: ["xmark.circle.fill", "cancel"],
  waiting: ["circle.dashed", "pending"],
  skipped: ["minus.circle", "do_not_disturb_on"],
  check: ["checkmark", "check"],
  copy: ["doc.on.doc", "content_copy"],
  share: ["square.and.arrow.up", "ios_share"],
  offline: ["wifi.slash", "wifi_off"],
  web: ["arrow.up.right.square", "open_in_new"],
  lock: ["lock.fill", "lock"],
  bell: ["bell.badge", "notifications_active"],
  scan: ["dot.radiowaves.left.and.right", "radar"],
  target: ["globe", "language"],
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, color }: { readonly name: IconName; readonly size?: number; readonly color: string }): ReactNode {
  const [ios, web] = ICONS[name];
  const symbol: SymbolViewProps["name"] = { ios, web, android: web };
  return <SymbolView name={symbol} size={size} tintColor={color} accessibilityElementsHidden importantForAccessibility="no" />;
}

export function SeverityBadge({ severity }: { readonly severity: Severity }): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={styles.badge}>
      <Icon name={severity} size={16} color={colors.tone[severity]} />
      <Txt kind="label" shade={severity}>{SEVERITY_LABEL[severity]}</Txt>
    </View>
  );
}

export function Card({ children, style }: { readonly children: ReactNode; readonly style?: StyleProp<ViewStyle> }): ReactNode {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }, style]}>{children}</View>;
}

export function Divider(): ReactNode {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: GAP }} />;
}

/** Puts a thin line between its children. */
export function Rows<T>({ items, render, keyOf }: { readonly items: readonly T[]; readonly render: (item: T) => ReactNode; readonly keyOf: (item: T) => string }): ReactNode {
  return (
    <Card>
      {items.map((item, index) => (
        <View key={keyOf(item)}>
          {index ? <Divider /> : null}
          {render(item)}
        </View>
      ))}
    </Card>
  );
}

interface RowProps {
  readonly children: ReactNode;
  readonly onPress?: () => void;
  readonly label?: string;
  readonly hint?: string;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly right?: ReactNode;
  readonly chevron?: boolean;
}

export function Row({ children, onPress, label, hint, selected, disabled, right, chevron = Boolean(onPress) }: RowProps): ReactNode {
  const { colors } = useTheme();
  const body = (
    <>
      <View style={styles.fill}>{children}</View>
      {right}
      {chevron ? <Icon name="chevron" size={13} color={colors.label} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }, disabled && styles.faded]}>
      {body}
    </Pressable>
  );
}

interface ButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  readonly look?: "lamp" | "plain" | "text" | "danger";
  readonly icon?: IconName;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

export function Button({ title, onPress, look = "lamp", icon, busy = false, disabled = false, style }: ButtonProps): ReactNode {
  const { colors } = useTheme();
  const off = busy || disabled;
  const ink = { lamp: colors.onLamp, plain: colors.title, text: colors.lampInk, danger: colors.tone.critical }[look];
  const back = { lamp: colors.lamp, plain: colors.card, text: "transparent", danger: "transparent" }[look];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: back, borderColor: look === "plain" ? colors.lineStrong : "transparent" }, (pressed || disabled) && styles.faded, style]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon ? <Icon name={icon} size={17} color={ink} /> : null}
      <Txt kind="strong" style={[styles.buttonText, { color: ink }]}>{title}</Txt>
    </Pressable>
  );
}

export function Notice({ icon = "info", tone = "info", children }: { readonly icon?: IconName; readonly tone?: Tone; readonly children: string }): ReactNode {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" accessible style={[styles.notice, { backgroundColor: colors.shade, borderColor: colors.line }]}>
      <Icon name={icon} size={18} color={colors.tone[tone]} />
      <Txt kind="small" shade="strong" style={styles.fill}>{children}</Txt>
    </View>
  );
}

export function SectionTitle({ children }: { readonly children: string }): ReactNode {
  return <Txt kind="heading" style={styles.section}>{children}</Txt>;
}

export function Empty({ icon, title, children, action }: { readonly icon: IconName; readonly title: string; readonly children: string; readonly action?: ReactNode }): ReactNode {
  const { colors } = useTheme();
  return (
    <Card style={styles.empty}>
      <Icon name={icon} size={30} color={colors.lampInk} />
      <Txt kind="heading" style={styles.center}>{title}</Txt>
      <Txt style={styles.center}>{children}</Txt>
      {action}
    </Card>
  );
}

/** Grey shapes while the first answer is on its way. */
export function Skeleton({ rows = 4 }: { readonly rows?: number }): ReactNode {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar" style={styles.skeleton}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[styles.bone, { backgroundColor: colors.shade }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  faded: { opacity: 0.55 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6 },
  card: { borderRadius: RADIUS, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { minHeight: 52, paddingHorizontal: GAP, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  button: { minHeight: 50, paddingHorizontal: 18, paddingVertical: 12, borderRadius: RADIUS, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  buttonText: { flexShrink: 1, textAlign: "center" },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: RADIUS, borderWidth: StyleSheet.hairlineWidth },
  section: { marginTop: 8 },
  empty: { alignItems: "center", gap: 10, paddingHorizontal: 24, paddingVertical: 32 },
  skeleton: { gap: 12 },
  bone: { height: 72, borderRadius: RADIUS },
});
