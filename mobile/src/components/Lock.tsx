// The Face ID lock, and the cover that hides scans in the app switcher.
import * as LocalAuthentication from "expo-local-authentication";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { lockedAtStart, shouldLock } from "@/lib/lock-rules";
import { readValue, saveValue } from "@/lib/storage";
import { useTheme } from "@/lib/theme";
import { Lantern } from "./Lantern";
import { Button, Txt } from "./ui";

interface LockValue {
  readonly enabled: boolean;
  /** True while the app waits for Face ID. */
  readonly locked: boolean;
  /** Asks for Face ID or the passcode. */
  readonly confirm: (reason: string) => Promise<boolean>;
  /** False on a phone without a passcode. */
  readonly canLock: () => Promise<boolean>;
  /** Turns the lock on or off, after Face ID or the passcode. Returns what to tell the person when it didn't work. */
  readonly setEnabled: (on: boolean) => Promise<string | null>;
}

const LockContext = createContext<LockValue | null>(null);

/** Face ID first. A browser preview has neither, so it always says yes. iOS offers the phone's passcode when Face ID fails. */
const askOwner = async (reason: string): Promise<boolean> => Platform.OS === "web" || (await LocalAuthentication.authenticateAsync({ promptMessage: reason, fallbackLabel: "Use passcode" })).success;

const canLock = async (): Promise<boolean> => Platform.OS === "web" || (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

/** iOS shows sheets above the rest of the app, so the cover needs its own layer on top of them. */
const OnTop = ({ children }: { readonly children: ReactNode }): ReactNode => (Platform.OS === "ios" ? <FullWindowOverlay>{children}</FullWindowOverlay> : children);

export function LockProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const { colors } = useTheme();
  const [enabled, setEnabledState] = useState(() => lockedAtStart(() => readValue("lock")));
  const [locked, setLocked] = useState(enabled);
  const [covered, setCovered] = useState(false);
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const confirm = useCallback(async (reason: string): Promise<boolean> => {
    if (asking.current) return false;
    asking.current = true;
    const ok = await askOwner(reason).catch(() => false);
    asking.current = false;
    return ok;
  }, []);
  const unlock = useCallback(async () => {
    if (await confirm("Unlock ScanLantern")) setLocked(false);
  }, [confirm]);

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

  const closed = enabled && locked;
  useEffect(() => {
    if (closed) void unlock();
  }, [closed, unlock]);

  const value = useMemo<LockValue>(
    () => ({
      enabled,
      locked: closed,
      confirm,
      canLock,
      setEnabled: async (on) => {
        if (on && !(await canLock())) return "Set a passcode on this iPhone first, in Settings. Then turn the lock on here.";
        if (!(await confirm(on ? "Turn on the lock" : "Turn off the lock"))) return null;
        try {
          saveValue("lock", on ? "on" : null);
        } catch {
          return "Your iPhone couldn't save this. Close the app, open it again and try once more.";
        }
        setLocked(false);
        setEnabledState(on);
        return null;
      },
    }),
    [closed, confirm, enabled],
  );

  return (
    <LockContext.Provider value={value}>
      <View style={styles.fill} accessibilityElementsHidden={closed} importantForAccessibility={closed ? "no-hide-descendants" : "auto"}>
        {children}
      </View>
      {closed || covered ? (
        <OnTop><View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.ground }]}>
          <Lantern size={84} />
          {closed && !covered ? (
            <>
              <Txt kind="title">ScanLantern is locked</Txt>
              <Button title="Unlock" icon="lock" onPress={() => void unlock()} style={styles.button} />
            </>
          ) : null}
        </View></OnTop>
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
