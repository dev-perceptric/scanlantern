// Warm paper and ink, for Day and Night. Buttons are ink. The lantern's yellow is kept for small marks.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { readValue, saveValue } from "./storage";

const DAY = {
  ground: "#fdfcfc",
  card: "#ffffff",
  tray: "#f3f2f0",
  pressed: "#eceae7",
  raised: "#ffffff",
  line: "#e5e3e1",
  lineStrong: "#d3d0cc",
  dot: "#dedbd7",
  title: "#130f0c",
  text: "#6b6560",
  action: "#130f0c",
  onAction: "#ffffff",
  lamp: "#ffc857",
  spark: "#e8a317",
  onLamp: "#130f0c",
  toggle: "#130f0c",
  tone: { danger: "#b3261e", warn: "#8f5a00", info: "#6b6560" },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type Palette = Shape<typeof DAY>;
export type Tone = keyof Palette["tone"];

const NIGHT: Palette = {
  ground: "#12100e",
  card: "#1b1816",
  tray: "#1a1715",
  pressed: "#292522",
  raised: "#48413c",
  line: "#2b2724",
  lineStrong: "#423c37",
  dot: "#312c28",
  title: "#f7f4f1",
  text: "#a8a19a",
  action: "#f7f4f1",
  onAction: "#130f0c",
  lamp: "#ffc857",
  spark: "#ffc857",
  onLamp: "#130f0c",
  toggle: "#b8811a",
  tone: { danger: "#ff8a80", warn: "#ffc857", info: "#a8a19a" },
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
