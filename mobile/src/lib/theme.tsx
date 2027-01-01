// Brand colors (brand/scanlantern.css), for Night and Day. The lamp is the only accent.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { readValue, saveValue } from "./storage";
import type { Severity } from "./types";

const FILLS = { critical: "#ff5a5f", high: "#ff8a45", medium: "#ffb547", low: "#5aa2ff", info: "#a9b4c8", ok: "#5fd98f" } as const;

const NIGHT = {
  ground: "#0b101b",
  card: "#111826",
  shade: "#161e2e",
  pressed: "#1c2537",
  line: "#1d2638",
  lineStrong: "#2c3750",
  title: "#f2f5fb",
  strong: "#d3d9e5",
  text: "#a9b2c4",
  label: "#8b95aa",
  lamp: "#ffc857",
  lampInk: "#ffc857",
  onLamp: "#14100a",
  tone: { critical: "#ff6b6e", high: "#ff9150", medium: "#ffbd4f", low: "#69a8ff", info: "#a9b4c8", ok: "#5fd98f" },
  fill: FILLS,
  glow: 0.16,
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : T[K] extends number ? number : Shape<T[K]> };
export type Palette = Shape<typeof NIGHT>;
export type Tone = Severity | "ok";

const DAY: Palette = {
  ground: "#f1f3f8",
  card: "#ffffff",
  shade: "#eef1f6",
  pressed: "#e4e8f0",
  line: "#dfe4ec",
  lineStrong: "#c3cbd8",
  title: "#0e1525",
  strong: "#253046",
  text: "#435069",
  label: "#576379",
  lamp: "#ffc857",
  lampInk: "#8a5400",
  onLamp: "#14100a",
  tone: { critical: "#c01d2b", high: "#b2420c", medium: "#8f5a00", low: "#1f5fc4", info: "#4f5d78", ok: "#1b7a3b" },
  fill: FILLS,
  glow: 0.3,
};

export const THEMES = ["auto", "day", "night"] as const;
export type ThemeChoice = (typeof THEMES)[number];
const isChoice = (value: string | null): value is ThemeChoice => THEMES.some((theme) => theme === value);

interface ThemeValue {
  readonly colors: Palette;
  readonly dark: boolean;
  readonly choice: ThemeChoice;
  readonly choose: (choice: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const system = useColorScheme();
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const saved = readValue("theme");
    return isChoice(saved) ? saved : "auto";
  });
  const dark = choice === "auto" ? system !== "light" : choice === "night";
  useEffect(() => {
    // Also tells iOS, so native bars, menus and keyboards match.
    if (Platform.OS !== "web") Appearance.setColorScheme(choice === "auto" ? "unspecified" : choice === "night" ? "dark" : "light");
  }, [choice]);
  const value = useMemo<ThemeValue>(
    () => ({
      colors: dark ? NIGHT : DAY,
      dark,
      choice,
      choose: (next) => {
        saveValue("theme", next);
        setChoice(next);
      },
    }),
    [dark, choice],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme needs a ThemeProvider above it.");
  return value;
}
