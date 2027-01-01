// Signatures and initials kept for next time, on this phone only.
import { useCallback, useEffect, useState } from "react";
import { loadKept, saveKept } from "./disk";
import type { Point } from "./types";

export interface SavedInk {
  readonly id: string;
  readonly name: "Signature" | "Initials";
  readonly strokes: readonly (readonly Point[])[];
}

const KEY = "signatures";

export function useSavedInk(): { readonly saved: readonly SavedInk[]; readonly keep: (ink: SavedInk) => Promise<void>; readonly forget: (id: string) => Promise<void> } {
  const [saved, setSaved] = useState<readonly SavedInk[]>([]);
  useEffect(() => {
    loadKept(KEY).then((text) => text && setSaved(JSON.parse(text) as readonly SavedInk[]), () => undefined); // written only below
  }, []);
  const store = useCallback(async (next: readonly SavedInk[]): Promise<void> => {
    await saveKept(KEY, JSON.stringify(next));
    setSaved(next);
  }, []);
  return { saved, keep: (ink) => store([...saved, ink]), forget: (id) => store(saved.filter((ink) => ink.id !== id)) };
}
