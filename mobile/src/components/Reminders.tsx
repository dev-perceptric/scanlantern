import { useEffect } from "react";
import { setReminders } from "@/lib/disk";
import { remindersFor } from "@/lib/identity";
import { useLibrary } from "@/lib/library";

/** Keeps this phone's reminders in step with the scans, also when a date changed on another phone. */
export function Reminders(): null {
  const { scans } = useLibrary();
  const list = scans && JSON.stringify(remindersFor(scans, new Date()));
  useEffect(() => {
    if (list) void setReminders(JSON.parse(list) as ReturnType<typeof remindersFor>).catch(() => undefined); // tried again at the next change or start
  }, [list]);
  return null;
}
