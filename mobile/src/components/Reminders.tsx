import { useEffect } from "react";
import { setReminders } from "@/lib/disk";
import type { Reminder } from "@/lib/identity";
import { useLibrary } from "@/lib/library";

/** Keeps this phone's reminders in step with the scans, also when a date changed on another phone. */
export function Reminders(): null {
  const { reminders } = useLibrary();
  const list = reminders && JSON.stringify(reminders);
  useEffect(() => {
    if (list) void setReminders(JSON.parse(list) as readonly Reminder[]).catch(() => undefined); // tried again at the next change or start
  }, [list]);
  return null;
}
