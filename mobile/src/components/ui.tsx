// The app's building blocks, in the brand's type and colors. Text follows the person's text size setting.
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import { useTheme, type Palette, type Tone } from "@/lib/theme";

export const FONTS = {
  "Newsreader-Display": require("../../assets/fonts/Newsreader-Display.ttf"),
  "Inter-Regular": require("../../assets/fonts/Inter-Regular.ttf"),
  "Inter-Medium": require("../../assets/fonts/Inter-Medium.ttf"),
  "Inter-SemiBold": require("../../assets/fonts/Inter-SemiBold.ttf"),
  "Plex-Mono": require("../../assets/fonts/IBMPlexMono-Regular.ttf"),
} as const;

export const TOUCH = 44;
export const GAP = 16;
/** The space between a screen's edge and what is on it. */
export const EDGE = 20;
export const RADIUS = 12;
const PILL = 99;

const TYPE = {
  display: { fontFamily: "Newsreader-Display", fontSize: 42, lineHeight: 45, letterSpacing: -1.1 },
  title: { fontFamily: "Newsreader-Display", fontSize: 31, lineHeight: 36, letterSpacing: -0.7 },
  heading: { fontFamily: "Newsreader-Display", fontSize: 24, lineHeight: 29, letterSpacing: -0.4 },
  body: { fontFamily: "Inter-Regular", fontSize: 16, lineHeight: 24, letterSpacing: -0.1 },
  strong: { fontFamily: "Inter-Medium", fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  small: { fontFamily: "Inter-Regular", fontSize: 14, lineHeight: 20 },
  label: { fontFamily: "Inter-Medium", fontSize: 13, lineHeight: 18 },
  code: { fontFamily: "Plex-Mono", fontSize: 13, lineHeight: 19 },
} satisfies Readonly<Record<string, TextStyle>>;

type Kind = keyof typeof TYPE;
type Shade = "title" | "text" | "onAction" | "onLamp" | Tone;

const TONES: readonly string[] = ["danger", "warn", "info"];
const isTone = (shade: Shade): shade is Tone => TONES.includes(shade);
const shadeOf = (colors: Palette, shade: Shade): string => (isTone(shade) ? colors.tone[shade] : colors[shade]);

const HEADINGS: readonly Kind[] = ["display", "title", "heading"];
const DEFAULT_SHADE: Readonly<Record<Kind, Shade>> = { display: "title", title: "title", heading: "title", body: "title", strong: "title", small: "text", label: "text", code: "text" };

interface TxtProps extends Omit<TextProps, "style"> {
  readonly kind?: Kind;
  readonly shade?: Shade;
  readonly style?: StyleProp<TextStyle>;
}

export function Txt({ kind = "body", shade, style, ...rest }: TxtProps): ReactNode {
  const { colors } = useTheme();
  return <Text accessibilityRole={HEADINGS.includes(kind) ? "header" : undefined} {...rest} style={[TYPE[kind], { color: shadeOf(colors, shade ?? DEFAULT_SHADE[kind]) }, style]} />;
}

/** SF Symbols on iPhone. The second name is the look-alike used when previewing in a browser. */
const ICONS = {
  chevron: ["chevron.right", "chevron_right"],
  down: ["chevron.down", "keyboard_arrow_down"],
  settings: ["gearshape", "settings"],
  warn: ["exclamationmark.triangle.fill", "warning"],
  info: ["info.circle", "info"],
  check: ["checkmark", "check"],
  copy: ["doc.on.doc", "content_copy"],
  share: ["square.and.arrow.up", "ios_share"],
  web: ["arrow.up.right.square", "open_in_new"],
  lock: ["lock.fill", "lock"],
  camera: ["camera.viewfinder", "document_scanner"],
  photos: ["photo.on.rectangle", "photo_library"],
  code: ["qrcode.viewfinder", "qr_code_scanner"],
  document: ["doc.text", "description"],
  id: ["person.text.rectangle", "badge"],
  text: ["text.alignleft", "notes"],
  sign: ["signature", "draw"],
  mark: ["rectangle.fill", "ink_eraser"],
  filter: ["camera.filters", "tune"],
  turn: ["rotate.right", "rotate_right"],
  trash: ["trash", "delete"],
  undo: ["arrow.uturn.backward", "undo"],
  earlier: ["arrow.left", "arrow_back"],
  later: ["arrow.right", "arrow_forward"],
  close: ["xmark", "close"],
  search: ["magnifyingglass", "search"],
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, color }: { readonly name: IconName; readonly size?: number; readonly color: string }): ReactNode {
  const [ios, web] = ICONS[name];
  const symbol: SymbolViewProps["name"] = { ios, web, android: web };
  return <SymbolView name={symbol} size={size} tintColor={color} accessibilityElementsHidden importantForAccessibility="no" />;
}

export function Card({ children, style }: { readonly children: ReactNode; readonly style?: StyleProp<ViewStyle> }): ReactNode {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }, style]}>{children}</View>;
}

export function Divider(): ReactNode {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: GAP }} />;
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
      {chevron ? <Icon name="chevron" size={13} color={colors.text} /> : null}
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
  readonly look?: "main" | "plain" | "text" | "danger";
  readonly icon?: IconName;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

export function Button({ title, onPress, look = "main", icon, busy = false, disabled = false, style }: ButtonProps): ReactNode {
  const { colors } = useTheme();
  const off = busy || disabled;
  const ink = { main: colors.onAction, plain: colors.title, text: colors.title, danger: colors.tone.danger }[look];
  const back = { main: colors.action, plain: colors.card, text: "transparent", danger: "transparent" }[look];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: back, borderColor: look === "plain" ? colors.line : "transparent" }, look === "plain" && styles.lift, (pressed || disabled) && styles.faded, style]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon ? <Icon name={icon} size={17} color={ink} /> : null}
      <Txt kind="strong" style={[styles.buttonText, { color: ink }]}>{title}</Txt>
    </Pressable>
  );
}

export function RoundButton({ icon, label, onPress }: { readonly icon: IconName; readonly label: string; readonly onPress: () => void }): ReactNode {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.round, styles.lift, { backgroundColor: colors.card, borderColor: colors.line }, pressed && styles.faded]}>
      <Icon name={icon} size={21} color={colors.title} />
    </Pressable>
  );
}

/** A few choices side by side, with the picked one raised. */
export function Segments<T extends string>({ options, value, onChange, disabled = false }: { readonly options: readonly { readonly value: T; readonly label: string }[]; readonly value: T; readonly onChange: (value: T) => void; readonly disabled?: boolean }): ReactNode {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={[styles.segments, { backgroundColor: colors.pressed }]}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: on, disabled }} disabled={disabled} onPress={() => onChange(option.value)} style={[styles.segment, on && styles.lift, { backgroundColor: on ? colors.raised : "transparent" }]}>
            <Txt kind="label" shade={on ? "title" : "text"} style={styles.center}>{option.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small typed note with its icon in a square. */
export function Tag({ icon, children, lit = false }: { readonly icon: IconName; readonly children: string; readonly lit?: boolean }): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: colors.card }]}>
      <View style={[styles.tagIcon, { backgroundColor: lit ? colors.lamp : colors.action }]}>
        <Icon name={icon} size={14} color={lit ? colors.onLamp : colors.onAction} />
      </View>
      <Txt kind="code" shade="title" style={styles.tagText}>{children}</Txt>
    </View>
  );
}

export function Notice({ icon = "info", tone = "info", children }: { readonly icon?: IconName; readonly tone?: Tone; readonly children: string }): ReactNode {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" accessible style={[styles.notice, { backgroundColor: colors.tray }]}>
      <Icon name={icon} size={18} color={colors.tone[tone]} />
      <Txt kind="small" shade="title" style={styles.fill}>{children}</Txt>
    </View>
  );
}

export function SectionTitle({ children }: { readonly children: string }): ReactNode {
  return <Txt kind="heading" style={styles.section}>{children}</Txt>;
}

export function Empty({ icon, title, children, action }: { readonly icon: IconName; readonly title: string; readonly children: string; readonly action?: ReactNode }): ReactNode {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.action }]}>
        <Icon name={icon} size={22} color={colors.onAction} />
      </View>
      <Txt kind="title">{title}</Txt>
      <Txt shade="text">{children}</Txt>
      {action}
    </View>
  );
}

/** Grey shapes while the first answer is on its way. */
export function Skeleton({ rows = 4 }: { readonly rows?: number }): ReactNode {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar" style={styles.skeleton}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[styles.bone, { backgroundColor: colors.tray }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: "center" },
  faded: { opacity: 0.55 },
  card: { borderRadius: RADIUS, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { minHeight: 52, paddingHorizontal: GAP, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  lift: { shadowColor: "#130f0c", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  button: { minHeight: 50, paddingHorizontal: 20, paddingVertical: 12, borderRadius: PILL, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  buttonText: { flexShrink: 1, textAlign: "center" },
  round: { width: 52, height: 52, borderRadius: PILL, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  segments: { flexDirection: "row", padding: 3, borderRadius: 24 },
  segment: { flex: 1, minHeight: TOUCH, paddingHorizontal: 6, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  tag: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", maxWidth: "100%" },
  tagIcon: { width: 28, minHeight: 28, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  tagText: { flexShrink: 1, paddingHorizontal: 9, paddingVertical: 4 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: RADIUS },
  section: { marginTop: 16 },
  empty: { alignItems: "flex-start", gap: 14, paddingVertical: 28 },
  emptyIcon: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  skeleton: { gap: 12 },
  bone: { height: 72, borderRadius: RADIUS },
});
