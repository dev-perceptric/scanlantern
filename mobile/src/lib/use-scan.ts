import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { problem } from "@/components/dialogs";
import { useLibrary } from "./library";
import type { Scan } from "./types";

/** The scan this screen is about, or null after it was deleted. */
export function useScan(): Scan | null {
  const { id } = useLocalSearchParams<{ id: string }>();
  return useLibrary().scans?.find((scan) => scan.id === id) ?? null;
}

/** Starts a scan or a photo import, then opens the result. */
export function useAdd(): (from: "camera" | "photos") => Promise<void> {
  const { add } = useLibrary();
  const router = useRouter();
  return async (from) => {
    try {
      const scan = await add(from);
      if (scan) router.push(`/scan/${scan.id}`);
    } catch (error) {
      problem("That scan didn't work", error);
    }
  };
}

/** Runs one task at a time, so a second tap can't start it twice. */
export function useTask(title: string): { readonly working: boolean; readonly run: (task: () => Promise<void>) => Promise<void> } {
  const [working, setWorking] = useState(false);
  return {
    working,
    run: async (task) => {
      if (working) return;
      setWorking(true);
      try {
        await task();
      } catch (error) {
        problem(title, error);
      } finally {
        setWorking(false);
      }
    },
  };
}
