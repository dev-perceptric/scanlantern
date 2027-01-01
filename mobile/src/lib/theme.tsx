// Green, ink and soft mint, for Day and Night. Yellow is kept for the lantern and small marks.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { readValue, saveValue } from "./storage";

const DAY = {
  ground: "#fcfcfc",
  card: "#ffffff",
  tray: "#e9f3f2",
  pressed: "#eef1f0",
  raised: "#ffffff",
  line: "#e4e7e6",
  lineStrong: "#cfd6d4",
  dot: "#c6ddd7",
  title: "#222222",
  text: "#565656",
  action: "#0b8168",
  onAction: "#ffffff",
  accent: "#075f50",
  lamp: "#ffc53d",
  onLamp: "#222222",
  toggle: "#0b8168",
  kind: { document: "#e9f3f2", id: "#f6eefb", receipt: "#e9f0fb", card: "#fdeeea", code: "#fff6dc" },
  kindInk: { document: "#075f50", id: "#7a3eb0", receipt: "#1f55a5", card: "#a63d1f", code: "#8a5a00" },
  tone: { danger: "#b3261e", warn: "#8a5a00", info: "#565656" },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type Palette = Shape<typeof DAY>;
export type Tone = keyof Palette["tone"];

const NIGHT: Palette = {
  ground: "#111413",
  card: "#1a1f1d",
  tray: "#16211e",
  pressed: "#222a27",
  raised: "#3a4642",
  line: "#28302d",
  lineStrong: "#3d4844",
  dot: "#26403a",
  title: "#f3f6f5",
  text: "#a5aeab",
  action: "#0b8168",
  onAction: "#ffffff",
  accent: "#7fd6bf",
  lamp: "#ffc53d",
  onLamp: "#222222",
  toggle: "#0b8168",
  kind: { document: "#16211e", id: "#231b2a", receipt: "#17202d", card: "#2c1c17", code: "#29230f" },
  kindInk: { document: "#7fd6bf", id: "#d2a8f0", receipt: "#9cc2f7", card: "#ffb199", code: "#ffc53d" },
  tone: { danger: "#ff8a80", warn: "#ffc53d", info: "#a5aeab" },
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
    try {
      const saved = readValue("theme");
      return isChoice(saved) ? saved : "auto";
    } catch {
      return "auto"; // iOS can refuse to read it, and a theme isn't worth stopping the app for
    }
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
        setChoice(next);
        try {
          saveValue("theme", next);
        } catch {
          // The theme still changes now. It goes back to the old one next time the app opens.
        }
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
