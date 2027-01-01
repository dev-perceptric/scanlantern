import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useBarOptions } from "@/components/header";
import { Doors } from "@/components/Doors";
import { LockProvider } from "@/components/Lock";
import { PhoneSearch } from "@/components/PhoneSearch";
import { Reminders } from "@/components/Reminders";
import { FONTS } from "@/components/ui";
import { FolderLocksProvider } from "@/lib/folder-locks";
import { LibraryProvider } from "@/lib/library";
import { SyncProvider } from "@/lib/sync-state";
import { ThemeProvider, useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

const SHEET = { presentation: "modal" } as const;

function Screens(): ReactNode {
  const { colors, dark } = useTheme();
  const bar = useBarOptions();
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationTheme value={{ ...base, colors: { ...base.colors, primary: colors.title, background: colors.ground, card: colors.card, text: colors.title, border: colors.line } }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Doors />
      <Stack screenOptions={bar}>
        <Stack.Screen name="index" options={{ headerShown: false, title: "Scans" }} />
        <Stack.Screen name="scan/[id]/index" options={{ title: "" }} />
        <Stack.Screen name="scan/[id]/page" options={{ title: "Edit page", gestureEnabled: false }} />
        <Stack.Screen name="scan/[id]/text" options={{ title: "Text" }} />
        <Stack.Screen name="scan/[id]/arrange" options={{ title: "Arrange pages", gestureEnabled: false }} />
        <Stack.Screen name="scan/[id]/move" options={{ ...SHEET, title: "Move pages to" }} />
        <Stack.Screen name="scan/[id]/crop" options={{ ...SHEET, title: "Crop", gestureEnabled: false }} />
        <Stack.Screen name="scan/[id]/contact" options={{ ...SHEET, title: "Card details" }} />
        <Stack.Screen name="sort" options={{ ...SHEET, title: "Sort and filter" }} />
        <Stack.Screen name="folder" options={{ ...SHEET, title: "Folder" }} />
        <Stack.Screen name="backup" options={{ title: "Backup" }} />
        <Stack.Screen name="scan/[id]/private" options={{ ...SHEET, title: "Private details" }} />
        <Stack.Screen name="scan/[id]/translate" options={{ title: "Translate" }} />
        <Stack.Screen name="scan/[id]/ask" options={{ title: "Summary" }} />
        <Stack.Screen name="scan/[id]/add" options={{ ...SHEET, title: "Add pages" }} />
        <Stack.Screen name="scan/[id]/share" options={{ ...SHEET, title: "Share" }} />
        <Stack.Screen name="scan/[id]/sign" options={{ ...SHEET, title: "Fill and sign", gestureEnabled: false }} />
        <Stack.Screen name="codes" options={{ ...SHEET, title: "Scan a code" }} />
        <Stack.Screen name="make-code" options={{ ...SHEET, title: "Make a code" }} />
        <Stack.Screen name="cards" options={{ title: "Business cards" }} />
        <Stack.Screen name="receipts" options={{ title: "Receipts" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="trash" options={{ title: "Recently deleted" }} />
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
        <FolderLocksProvider>
          <LibraryProvider>
            <SyncProvider>
              <Reminders />
              <PhoneSearch />
              <Screens />
            </SyncProvider>
          </LibraryProvider>
        </FolderLocksProvider>
      </LockProvider>
    </ThemeProvider>
  );
}
