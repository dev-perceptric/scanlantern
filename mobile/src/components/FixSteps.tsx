// How to fix a finding: the steps, then per-setup commands that can be copied.
import * as Clipboard from "expo-clipboard";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import { commandIn } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import type { Finding } from "@/lib/types";
import { Card, Divider, GAP, Icon, Row, Rows, TOUCH, Txt } from "./ui";

const COPIED_MS = 2_000;

export function CopyButton({ text, label }: { readonly text: string; readonly label: string }): ReactNode {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async (): Promise<void> => {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    AccessibilityInfo.announceForAccessibility("Copied");
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => void copy()} style={styles.copy}>
      <Icon name={copied ? "check" : "copy"} size={17} color={copied ? colors.tone.ok : colors.lampInk} />
    </Pressable>
  );
}

function Setup({ name, steps }: { readonly name: string; readonly steps: readonly string[] }): ReactNode {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Steps for ${name}`} onPress={() => setOpen(!open)} style={styles.setup}>
        <Txt kind="strong" style={styles.fill}>{name}</Txt>
        <Icon name={open ? "up" : "down"} size={14} color={colors.label} />
      </Pressable>
      {open
        ? steps.map((step) => (
            <View key={step}>
              <Divider />
              <View style={styles.command}>
                <Txt kind="code" selectable style={styles.fill}>{step}</Txt>
                <CopyButton text={commandIn(step)} label={`Copy: ${commandIn(step)}`} />
              </View>
            </View>
          ))
        : null}
    </Card>
  );
}

export function FixSteps({ fix }: { readonly fix: Finding["fix"] }): ReactNode {
  const { colors } = useTheme();
  const numbered = fix.steps.map((text, index) => ({ text, number: index + 1 }));
  return (
    <>
      {numbered.length ? (
        <Rows
          items={numbered}
          keyOf={(step) => String(step.number)}
          render={({ text, number }) => (
            <Row>
              <View accessible accessibilityLabel={`Step ${number}. ${text}`} style={styles.step}>
                <View style={[styles.number, { backgroundColor: colors.shade }]}>
                  <Txt kind="label" shade="lampInk" maxFontSizeMultiplier={1.3}>{number}</Txt>
                </View>
                <Txt shade="strong" selectable style={styles.fill}>{text}</Txt>
              </View>
            </Row>
          )}
        />
      ) : (
        <Txt>{"We don't have fix steps for this one yet. Try searching its title or CVE with your software's name."}</Txt>
      )}
      {Object.entries(fix.by ?? {}).map(([name, steps]) => <Setup key={name} name={name} steps={steps} />)}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  copy: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  setup: { minHeight: 52, paddingHorizontal: GAP, flexDirection: "row", alignItems: "center" },
  command: { flexDirection: "row", alignItems: "center", paddingLeft: GAP, paddingVertical: 6 },
  step: { flexDirection: "row", gap: 12 },
  number: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
});
