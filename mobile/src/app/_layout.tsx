import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useBarOptions } from "@/components/header";
import { LockProvider } from "@/components/Lock";
import { FONTS } from "@/components/ui";
import { LibraryProvider } from "@/lib/library";
import { ThemeProvider, useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

const SHEET = { presentation: "modal" } as const;

function Screens(): ReactNode {
  const { colors, dark } = useTheme();
  const bar = useBarOptions();
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationTheme value={{ ...base, colors: { ...base.colors, primary: colors.lampInk, background: colors.ground, card: colors.card, text: colors.title, border: colors.line } }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={bar}>
        <Stack.Screen name="index" options={{ title: "Scans", headerLargeTitleEnabled: true }} />
        <Stack.Screen name="scan/[id]/index" options={{ title: "" }} />
        <Stack.Screen name="scan/[id]/page" options={{ title: "Edit page", gestureEnabled: false }} />
        <Stack.Screen name="scan/[id]/text" options={{ title: "Text" }} />
        <Stack.Screen name="scan/[id]/share" options={{ ...SHEET, title: "Share" }} />
        <Stack.Screen name="scan/[id]/sign" options={{ ...SHEET, title: "Sign", gestureEnabled: false }} />
        <Stack.Screen name="codes" options={{ ...SHEET, title: "Scan a code" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="licenses" options={{ title: "Font licenses" }} />
      </Stack>
    </NavigationTheme>
  );
}

export default function RootLayout(): ReactNode {
  const [loaded, failed] = useFonts(FONTS);
  const ready = loaded || failed !== null;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <ThemeProvider>
      <LockProvider>
        <LibraryProvider>
          <Screens />
        </LibraryProvider>
      </LockProvider>
    </ThemeProvider>
  );
}
