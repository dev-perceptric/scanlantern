const LOCK_AFTER_MS = 60_000;

/** Whether to ask for Face ID again, given when the app went to the background. A clock set back counts as time passed. */
export const shouldLock = (enabled: boolean, leftAt: number | null, now: number): boolean => enabled && leftAt !== null && (now < leftAt || now - leftAt >= LOCK_AFTER_MS);
