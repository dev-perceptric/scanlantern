import { sql } from "../db";

const KEEP_DAYS = 30;

/** Drops free tool results older than 30 days. The worker calls this every hour. Kept apart from store.ts, which needs the web request. */
export async function purgeToolResults(): Promise<number> {
  const rows = await sql`delete from tool_results where created_at < now() - make_interval(days => ${KEEP_DAYS}) returning id`;
  return rows.length;
}
