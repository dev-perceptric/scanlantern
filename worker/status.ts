// Tells the admin panel the worker is alive: a check-in every minute, with disk use and the OpenVAS feed version.
import { statfs } from "node:fs/promises";
import { sql } from "../src/lib/db";
import { openvasFeedVersion } from "./gvm";

const FEED_EVERY_MS = 3_600_000;
const state = { feed: null as string | null, feedCheckedAt: 0 }; // the feed changes weekly, so it is read once an hour

async function disk(): Promise<{ readonly used: number; readonly total: number } | null> {
  try {
    const stats = await statfs("/");
    return { used: (stats.blocks - stats.bfree) * stats.bsize, total: stats.blocks * stats.bsize };
  } catch {
    return null;
  }
}

/** Writes the worker's check-in to app_settings.worker_status. */
export async function reportStatus(lanes: number): Promise<void> {
  if (Date.now() - state.feedCheckedAt > FEED_EVERY_MS) {
    state.feed = await openvasFeedVersion();
    state.feedCheckedAt = Date.now();
  }
  const value = { at: new Date().toISOString(), lanes, disk: await disk(), openvasFeed: state.feed };
  await sql`
    insert into app_settings (key, value) values ('worker_status', ${sql.json(value)})
    on conflict (key) do update set value = excluded.value`;
}
