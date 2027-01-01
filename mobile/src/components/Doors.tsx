// Does what someone asked for outside the app, once the scans are loaded and the app is unlocked.
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { onDoor, takeDoors } from "@/lib/disk";
import { doorFrom } from "@/lib/doors";
import { useLibrary } from "@/lib/library";
import { useAdd } from "@/lib/use-scan";
import { problem } from "./dialogs";
import { useLock } from "./Lock";

/** Several shared files arrive one by one, and belong in one scan. */
const TOGETHER_MS = 400;

export function Doors(): null {
  const router = useRouter();
  const { scans, addFiles } = useLibrary();
  const { locked } = useLock();
  const add = useAdd();
  const ready = scans !== null && !locked;
  const newest = useRef({ add, addFiles, router });
  const working = useRef(false);
  useEffect(() => {
    newest.current = { add, addFiles, router };
  });

  const enter = useCallback(async (): Promise<void> => {
    if (working.current) return;
    working.current = true;
    try {
      for (let doors = takeDoors(); doors.length; doors = takeDoors()) {
        const asked = doors.flatMap((text) => doorFrom(text) ?? []);
        const files = asked.flatMap((door) => (door.type === "file" ? [door.uri] : []));
        const { add: scan, addFiles: open, router: go } = newest.current;
        if (files.length) {
          go.dismissTo("/");
          const made = await open(files);
          if (made) go.push(`/scan/${made.id}`);
        }
        const last = asked.filter(({ type }) => type !== "file").at(-1);
        if (!last) continue;
        go.dismissTo("/");
        if (last.type === "codes") go.push("/codes");
        else if (last.type === "scan") go.push(`/scan/${last.id}`);
        else if (last.type === "add") await scan(last.from);
      }
    } catch (error) {
      problem("That file didn't open", error);
    } finally {
      working.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    let timer = setTimeout(() => void enter(), TOGETHER_MS);
    const stop = onDoor(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void enter(), TOGETHER_MS);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [enter, ready]);
  return null;
}
