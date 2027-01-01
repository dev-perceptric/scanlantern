// Which scans a locked folder hides.

/** "locked" is null when the list can't be read. Every folder counts as locked then. */
export const isHidden = ({ folder }: { readonly folder: string | null }, locked: readonly string[] | null, open: readonly string[]): boolean =>
  folder !== null && (locked === null || locked.includes(folder)) && !open.includes(folder);

/** The saved list, or null when it can't be read. */
export function lockedFrom(read: () => string | null): readonly string[] | null {
  try {
    const saved: unknown = JSON.parse(read() ?? "[]");
    return Array.isArray(saved) ? saved.filter((name) => typeof name === "string") : null;
  } catch {
    return null;
  }
}
