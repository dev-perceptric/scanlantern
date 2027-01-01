import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Platform } from "react-native";
import { useSession } from "./session";
import type { One, Scan } from "./types";

/** Starts a scan of a target, or finds the one already running, and opens it. */
export function useStartScan(): { readonly busy: boolean; readonly start: (targetId: string) => Promise<void> } {
  const { api } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    start: async (targetId) => {
      setBusy(true);
      try {
        const { data } = await api<One<Scan>>(`/targets/${targetId}/scans`, { method: "POST" });
        router.push(`/scan/${data.id}`);
      } catch (error) {
        const text = error instanceof Error ? error.message : "Try again in a minute.";
        if (Platform.OS === "web") window.alert(text);
        else Alert.alert("The scan didn't start", text);
      } finally {
        setBusy(false);
      }
    },
  };
}
