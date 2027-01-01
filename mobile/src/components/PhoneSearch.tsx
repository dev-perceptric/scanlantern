// Keeps iPhone search up to date, when the person turned that on.
import { useEffect, useState } from "react";
import { setSearch } from "@/lib/disk";
import { useFolderLocks } from "@/lib/folder-locks";
import { useLibrary } from "@/lib/library";
import { searchItems } from "@/lib/search-items";
import { usePhoneSearch } from "@/lib/phone-search";

/** Edits come in bursts, so this waits for a quiet moment. */
const QUIET_MS = 3_000;

export function PhoneSearch(): null {
  const { scans } = useLibrary();
  const { locked } = useFolderLocks();
  const { enabled } = usePhoneSearch();
  const [used, setUsed] = useState(enabled);
  useEffect(() => {
    if (!scans || (!enabled && !used)) return undefined;
    const timer = setTimeout(() => void setSearch(enabled ? searchItems(scans, locked) : []).then(() => setUsed(enabled), () => undefined), enabled ? QUIET_MS : 0); // tried again at the next change
    return () => clearTimeout(timer);
  }, [enabled, locked, scans, used]);
  return null;
}
