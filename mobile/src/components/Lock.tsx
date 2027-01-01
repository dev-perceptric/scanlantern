// The Face ID lock, and the cover that hides findings in the app switcher.
import * as LocalAuthentication from "expo-local-authentication";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { shouldLock } from "@/lib/lock-rules";
import { useSession } from "@/lib/session";
import { readValue, saveValue } from "@/lib/storage";
import { useTheme } from "@/lib/theme";
import { Lantern } from "./Lantern";
import { Button, Txt } from "./ui";

interface LockValue {
  readonly enabled: boolean;
  /** Turns the lock on or off, after Face ID or the passcode. Returns what to tell the person when it didn't work. */
  readonly setEnabled: (on: boolean) => Promise<string | null>;
}

const LockContext = createContext<LockValue | null>(null);

/** Face ID first. iOS offers the phone's passcode when Face ID fails. */
const askOwner = async (reason: string): Promise<boolean> => (await LocalAuthentication.authenticateAsync({ promptMessage: reason, fallbackLabel: "Use passcode" })).success;

export function LockProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const { loggedIn, logOut } = useSession();
  const { colors } = useTheme();
  const [enabled, setEnabledState] = useState(() => readValue("lock") === "on");
  const [locked, setLocked] = useState(enabled);
  const [covered, setCovered] = useState(false);
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    const ok = await askOwner("Unlock ScanLantern").catch(() => false);
    asking.current = false;
    if (ok) setLocked(false);
  }, []);

  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      // iOS reports "inactive" while the Face ID prompt is up, so only a real trip to the background counts.
      setCovered(state !== "active" && !asking.current);
      if (state === "background") leftAt.current ??= Date.now();
      if (state === "active") {
        if (shouldLock(enabled, leftAt.current, Date.now())) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => watching.remove();
  }, [enabled]);

  const closed = loggedIn && enabled && locked;
  useEffect(() => {
    if (closed) void unlock();
  }, [closed, unlock]);

  // The next person to log in on this phone starts without a lock.
  const wasLoggedIn = useRef(loggedIn);
  useEffect(() => {
    if (wasLoggedIn.current && !loggedIn) {
      saveValue("lock", null);
      setEnabledState(false);
      setLocked(false);
    }
    wasLoggedIn.current = loggedIn;
  }, [loggedIn]);

  const value = useMemo<LockValue>(
    () => ({
      enabled,
      setEnabled: async (on) => {
        if (on && (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return "Set a passcode on this iPhone first, in Settings. Then turn the lock on here.";
        asking.current = true;
        const ok = await askOwner(on ? "Turn on the lock" : "Turn off the lock").catch(() => false);
        asking.current = false;
        if (!ok) return null;
        saveValue("lock", on ? "on" : null);
        setLocked(false);
        setEnabledState(on);
        return null;
      },
    }),
    [enabled],
  );

  return (
    <LockContext.Provider value={value}>
      <View style={styles.fill} accessibilityElementsHidden={closed} importantForAccessibility={closed ? "no-hide-descendants" : "auto"}>
        {children}
      </View>
      {closed || (covered && loggedIn) ? (
        <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.ground }]}>
          <Lantern size={84} />
          {closed && !covered ? (
            <>
              <Txt kind="title">ScanLantern is locked</Txt>
              <Button title="Unlock" icon="lock" onPress={() => void unlock()} style={styles.button} />
              <Button title="Log out" look="text" onPress={() => void logOut()} />
            </>
          ) : null}
        </View>
      ) : null}
    </LockContext.Provider>
  );
}

export function useLock(): LockValue {
  const value = useContext(LockContext);
  if (!value) throw new Error("useLock needs a LockProvider above it.");
  return value;
}

const styles = StyleSheet.create({ fill: { flex: 1 }, cover: { alignItems: "center", justifyContent: "center", gap: 20, padding: 32 }, button: { minWidth: 200 } });
