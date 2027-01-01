// Folders that ask for Face ID. The choice stays on this iPhone.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { useLock } from "@/components/Lock";
import { lockedFrom } from "./folder-rules";
import { shouldLock } from "./lock-rules";
import { EVERYTHING } from "./shelf";
import { setView } from "./shelf-state";
import { readValue, saveValue } from "./storage";

interface FolderLocks {
  /** Null when iOS can't read the list. Every folder counts as locked then. */
  readonly locked: readonly string[] | null;
  /** The ones opened with Face ID for now. */
  readonly open: readonly string[];
  /** Asks for Face ID. True when the folder may be shown. */
  readonly unlock: (folder: string) => Promise<boolean>;
  /** Returns what to tell the person when it didn't work. */
  readonly setLocked: (folder: string, on: boolean) => Promise<string | null>;
  /** Keeps the lock when a folder gets another name. */
  readonly rename: (from: string, to: string) => void;
}

const FolderLocksContext = createContext<FolderLocks | null>(null);

export function FolderLocksProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const { confirm, canLock } = useLock();
  const [locked, setList] = useState(() => lockedFrom(() => readValue("folders")));
  const [open, setOpen] = useState<readonly string[]>([]);
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "background") leftAt.current ??= Date.now();
      if (state !== "active") return;
      if (shouldLock(open.length > 0, leftAt.current, Date.now())) {
        setOpen([]);
        setView(EVERYTHING);
      }
      leftAt.current = null;
    });
    return () => watching.remove();
  }, [open]);

  const save = useCallback((next: readonly string[]): void => {
    saveValue("folders", JSON.stringify(next));
    setList(next);
  }, []);

  const value = useMemo<FolderLocks>(
    () => ({
      locked,
      open,
      unlock: async (folder) => {
        if (open.includes(folder) || (locked !== null && !locked.includes(folder))) return true;
        const ok = await confirm(`Open ${folder}`);
        if (ok) setOpen((now) => [...now, folder]);
        return ok;
      },
      setLocked: async (folder, on) => {
        if (on && !(await canLock())) return "Set a passcode on this iPhone first, in Settings. Then lock the folder here.";
        if (!(await confirm(on ? `Lock ${folder}` : `Take the lock off ${folder}`))) return null;
        try {
          save([...(locked ?? []).filter((name) => name !== folder), ...(on ? [folder] : [])]);
        } catch {
          return "Your iPhone couldn't save this. Close the app, open it again and try once more.";
        }
        if (on) setOpen((now) => [...now, folder]); // the person is looking at it, so it closes after they leave
        return null;
      },
      rename: (from, to) => {
        if (!locked?.includes(from)) return;
        save([...locked.filter((name) => name !== from && name !== to), to]);
        setOpen((now) => [...now, to]);
      },
    }),
    [canLock, confirm, locked, open, save],
  );
  return <FolderLocksContext.Provider value={value}>{children}</FolderLocksContext.Provider>;
}

export function useFolderLocks(): FolderLocks {
  const value = useContext(FolderLocksContext);
  if (!value) throw new Error("useFolderLocks needs a FolderLocksProvider above it.");
  return value;
}
