// Runs iCloud sync when it's turned on: as the app opens, after each change here, and when another phone changes something.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { cloud, cloudReady, watchCloud } from "./disk";
import { useLibrary } from "./library";
import { readValue, saveValue } from "./storage";

export type SyncStep = "working" | "done" | "waiting" | "noCloud" | "failed";

interface SyncValue {
  readonly enabled: boolean;
  readonly step: SyncStep;
  /** Returns what to tell the person when the choice couldn't be saved. */
  readonly setEnabled: (on: boolean) => string | null;
  /** What deleting something for good means with the choice they made. */
  readonly eraseText: string;
}

/** Edits come in bursts, so sync waits for a quiet moment. */
const QUIET_MS = 2_000;
const RETRY_MS = 30_000;

const SyncContext = createContext<SyncValue | null>(null);

function savedChoice(): boolean {
  try {
    return readValue("sync") === "on";
  } catch {
    return false; // iOS can refuse to read it, and staying on this phone is the safe side
  }
}

export function SyncProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const { scans, syncWith } = useLibrary();
  const [enabled, setOn] = useState(savedChoice);
  const [step, setStep] = useState<SyncStep>("working");
  const [round, setRound] = useState(0);
  const newest = useRef({ enabled, syncWith });
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    newest.current = { enabled, syncWith };
  }, [enabled, syncWith]);

  const run = useCallback(async () => {
    again.current = true;
    if (running.current) return;
    running.current = true;
    while (again.current && newest.current.enabled) {
      again.current = false;
      setStep("working");
      try {
        setStep(!(await cloudReady()) ? "noCloud" : (await newest.current.syncWith(cloud)).waiting ? "waiting" : "done");
      } catch {
        setStep("failed");
      }
    }
    running.current = false;
    setRound((count) => count + 1);
  }, []);

  const soon = useCallback(
    (delay: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), delay);
    },
    [run],
  );

  // Syncing before the list is open would look like a phone without scans.
  const ready = enabled && scans !== null;
  useEffect(() => {
    if (!ready) return;
    void run();
    const opened = AppState.addEventListener("change", (state) => state === "active" && void run());
    const stopWatching = watchCloud(() => soon(QUIET_MS));
    return () => {
      opened.remove();
      stopWatching();
      clearTimeout(timer.current);
    };
  }, [ready, run, soon]);

  useEffect(() => {
    if (ready) soon(QUIET_MS);
  }, [ready, scans, soon]);

  useEffect(() => {
    if (!ready || step === "done" || step === "working") return;
    const retry = setTimeout(() => void run(), RETRY_MS);
    return () => clearTimeout(retry);
  }, [ready, step, round, run]);

  const value = useMemo<SyncValue>(
    () => ({
      enabled,
      step,
      setEnabled: (on) => {
        try {
          saveValue("sync", on ? "on" : "off");
        } catch {
          return "Your iPhone couldn't save this. Close the app, open it again and try once more.";
        }
        setOn(on);
        return null;
      },
      eraseText: enabled ? "It's removed from iCloud and your other iPhones too. You can't undo this." : "It's removed from this iPhone for good.",
    }),
    [enabled, step],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error("useSync needs a SyncProvider above it.");
  return value;
}
