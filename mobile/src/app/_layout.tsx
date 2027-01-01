import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useBarOptions } from "@/components/header";
import { LockProvider } from "@/components/Lock";
import { FONTS } from "@/components/ui";
import { SessionProvider, useSession } from "@/lib/session";
import { ThemeProvider, useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

const SHEET = { presentation: "modal" } as const;
const SMALL_SHEET = { presentation: "formSheet" as const, sheetAllowedDetents: [0.65, 1], sheetGrabberVisible: true };

function Screens(): ReactNode {
  const { loggedIn, pendingToken } = useSession();
  const { colors, dark } = useTheme();
  const bar = useBarOptions();
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationTheme value={{ ...base, colors: { ...base.colors, primary: colors.lampInk, background: colors.ground, card: colors.card, text: colors.title, border: colors.line } }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={bar}>
        <Stack.Protected guard={loggedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Back" }} />
          <Stack.Screen name="finding/[id]/index" options={{ title: "Finding" }} />
          <Stack.Screen name="finding/[id]/status" options={SHEET} />
          <Stack.Screen name="finding/[id]/comment" options={SHEET} />
          <Stack.Screen name="target/[id]" options={{ title: "Target" }} />
          <Stack.Screen name="scan/[id]" options={{ title: "Scan" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="workspaces" options={{ ...SHEET, title: "Workspaces" }} />
          <Stack.Screen name="filters" options={{ ...SMALL_SHEET, title: "Filters" }} />
        </Stack.Protected>
        <Stack.Protected guard={!loggedIn}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!loggedIn && pendingToken !== null}>
          <Stack.Screen name="code" options={{ title: "Two-factor code" }} />
        </Stack.Protected>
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
      <SessionProvider>
        <LockProvider>
          <Screens />
        </LockProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}
