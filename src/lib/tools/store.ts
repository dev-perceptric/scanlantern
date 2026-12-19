import { randomBytes } from "node:crypto";
import { sql } from "../db";
import { rateLimit } from "../auth";
import type { ToolId } from "./catalog";
import type { ToolResult } from "./run";

const SLUG_BYTES = 9;
const CACHE_MINUTES = 10;

/** Per visitor: 10 a minute and 100 a day. Per host, from everyone: 30 an hour. */
const PER_MINUTE = 10;
const PER_DAY = 100;
const PER_HOST_HOUR = 30;
const MINUTE_S = 60;
const HOUR_S = 3_600;
const DAY_S = 86_400;

export const LIMITS = {
  perMinute: { count: PER_MINUTE, seconds: MINUTE_S },
  perDay: { count: PER_DAY, seconds: DAY_S },
  perHost: { count: PER_HOST_HOUR, seconds: HOUR_S },
} as const;

/** A short random id for the share link, safe in a URL. */
export const newSlug = (): string => randomBytes(SLUG_BYTES).toString("base64url");

// Share link ids: 12 URL-safe base64 characters. Matches "aB3_x-9QzK1m"; rejects "../etc" and "short".
// Try it: https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9_-%5D%7B12%7D%24&testString=aB3_x-9QzK1m
const SLUG = /^[A-Za-z0-9_-]{12}$/;

export const isSlug = (value: string): boolean => SLUG.test(value);

/** The message to show when this visitor has run too many checks, or undefined when they may go on. */
export async function visitorLimit(ip: string): Promise<string | undefined> {
  const [minute, day] = await Promise.all([
    rateLimit(`tool:min:${ip}`, LIMITS.perMinute.count, LIMITS.perMinute.seconds),
    rateLimit(`tool:day:${ip}`, LIMITS.perDay.count, LIMITS.perDay.seconds),
  ]);
  if (!day) return "You've run 100 checks today. Sign up free to keep scanning.";
  return minute ? undefined : "You've run a lot of checks in a minute. Wait a moment and try again.";
}

/** False when this host has been checked 30 times this hour by everyone combined. */
export const hostAllowed = async (host: string): Promise<boolean> => rateLimit(`tool:host:${host}`, LIMITS.perHost.count, LIMITS.perHost.seconds);

/** The share id of a finished result for this tool and host from the last 10 minutes. Failed checks are run again. */
export async function recentSlug(tool: ToolId, host: string): Promise<string | undefined> {
  const [row] = await sql`
    select id from tool_results
    where tool = ${tool} and host = ${host} and result->>'grade' is not null and created_at > now() - make_interval(mins => ${CACHE_MINUTES})
    order by created_at desc limit 1`;
  return row ? String(row.id) : undefined;
}

export async function saveResult(result: ToolResult): Promise<string> {
  const slug = newSlug();
  // postgres.js types json input as its own JSONValue; ToolResult is plain strings, numbers and arrays
  await sql`insert into tool_results (id, tool, host, result) values (${slug}, ${result.tool}, ${result.host}, ${sql.json(result as unknown as Parameters<typeof sql.json>[0])})`;
  return slug;
}

export async function loadResult(tool: ToolId, slug: string): Promise<ToolResult | undefined> {
  if (!isSlug(slug)) return undefined;
  const [row] = await sql`select result from tool_results where id = ${slug} and tool = ${tool}`;
  // Only saveResult writes this column, always with a ToolResult
  return row ? (row.result as ToolResult) : undefined;
}
