// Phone logins: a bearer token per phone. Tokens live in the sessions table as web logins do, under their own kind, so neither works as the other.
import type { User } from "./auth";
import { randomToken, sha256 } from "./crypto";
import { sql } from "./db";

export const MOBILE_PREFIX = "slm_";
const SESSION_DAYS = 90;
const PENDING_2FA_MINUTES = 10;
const DAY_SECONDS = 86_400;
const MINUTE_SECONDS = 60;
const TOUCH_EVERY = "1 day";

export interface MobileSession {
  /** The stored sha256 of the token. */
  readonly id: string;
  readonly user: User;
  readonly pending2fa: boolean;
}

/** The caller's address, as Traefik reports it. Reads the request itself, so it works outside Next's request scope. */
export const requestIp = (request: Request): string => (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";

/** Starts a phone session and returns its token. With pending2fa it can only be used to send the two-factor code. */
export async function startMobileSession(userId: string, pending2fa: boolean, ip: string, userAgent: string): Promise<string> {
  const token = `${MOBILE_PREFIX}${randomToken()}`;
  const ttl = pending2fa ? PENDING_2FA_MINUTES * MINUTE_SECONDS : SESSION_DAYS * DAY_SECONDS;
  await sql`
    insert into sessions (id, user_id, kind, pending_2fa, ip, user_agent, expires_at)
    values (${sha256(token)}, ${userId}, 'mobile', ${pending2fa}, ${ip}, ${userAgent}, now() + ${ttl} * interval '1 second')`;
  return token;
}

/** Full sessions last 90 days from their last use. The write happens at most once a day. */
async function touch(id: string): Promise<void> {
  await sql`
    update sessions set last_used_at = now(), expires_at = now() + ${SESSION_DAYS * DAY_SECONDS} * interval '1 second'
    where id = ${id} and not pending_2fa and last_used_at < now() - ${TOUCH_EVERY}::interval`;
}

export async function readMobileSession(token: string): Promise<MobileSession | undefined> {
  if (!token.startsWith(MOBILE_PREFIX)) return undefined;
  const [row] = await sql`
    select s.id, s.pending_2fa, u.id as user_id, u.email, u.name, u.totp_enabled, u.is_admin
    from sessions s join users u on u.id = s.user_id
    where s.id = ${sha256(token)} and s.kind = 'mobile' and s.expires_at > now()`;
  if (!row) return undefined;
  const id = String(row.id);
  await touch(id);
  return {
    id,
    user: { id: String(row.user_id), email: String(row.email), name: String(row.name), totpEnabled: Boolean(row.totp_enabled), isAdmin: Boolean(row.is_admin) },
    pending2fa: Boolean(row.pending_2fa),
  };
}

export async function endMobileSession(id: string): Promise<void> {
  await sql`delete from sessions where id = ${id} and kind = 'mobile'`;
}

/** Removes web and phone sessions that ran out. Returns how many. */
export async function deleteExpiredSessions(): Promise<number> {
  return (await sql`delete from sessions where expires_at <= now()`).count;
}
