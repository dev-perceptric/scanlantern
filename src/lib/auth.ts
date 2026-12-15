import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hash, verify } from "@node-rs/argon2";
import { sql } from "./db";
import { randomToken, sha256 } from "./crypto";

const COOKIE = "sl_session";
const SESSION_DAYS = 30;
const PENDING_2FA_MINUTES = 10;
const DAY_SECONDS = 86_400;
const MINUTE_SECONDS = 60;

export type Role = "owner" | "admin" | "member" | "viewer";

export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly totpEnabled: boolean;
}

export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly plan: string;
  readonly alertEmail: string | null;
  /** The time zone last picked for a schedule, or null before the first pick. */
  readonly timeZone: string | null;
  readonly role: Role;
}

export const hashPassword = (password: string): Promise<string> => hash(password);

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

export async function clientIp(): Promise<string> {
  const list = (await headers()).get("x-forwarded-for") ?? "";
  return list.split(",")[0]?.trim() || "unknown";
}

/** Starts a session. With pending2fa the user still has to enter an authenticator code before anything else works. */
export async function startSession(userId: string, pending2fa: boolean): Promise<void> {
  const token = randomToken();
  const ttl = pending2fa ? PENDING_2FA_MINUTES * MINUTE_SECONDS : SESSION_DAYS * DAY_SECONDS;
  const h = await headers();
  await sql`
    insert into sessions (id, user_id, pending_2fa, ip, user_agent, expires_at)
    values (${sha256(token)}, ${userId}, ${pending2fa}, ${await clientIp()}, ${h.get("user-agent") ?? ""}, now() + ${ttl} * interval '1 second')`;
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: ttl });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await sql`delete from sessions where id = ${sha256(token)}`;
  jar.delete(COOKIE);
}

interface SessionRow {
  readonly user: User;
  readonly pending2fa: boolean;
}

export async function getSession(): Promise<SessionRow | undefined> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return undefined;
  const [row] = await sql`
    select u.id, u.email, u.name, u.totp_enabled, s.pending_2fa
    from sessions s join users u on u.id = s.user_id
    where s.id = ${sha256(token)} and s.expires_at > now()`;
  if (!row) return undefined;
  return {
    user: { id: row.id, email: row.email, name: row.name, totpEnabled: row.totp_enabled },
    pending2fa: row.pending_2fa,
  };
}

/** Replaces a half-finished (password only) session with a full one after the 2FA code checks out. */
export async function completeTwoFactor(userId: string): Promise<void> {
  await endSession();
  await startSession(userId, false);
}

export async function requireUser(): Promise<User> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.pending2fa) redirect("/login/2fa");
  return session.user;
}

export async function workspaceFor(userId: string): Promise<Workspace | undefined> {
  const [row] = await sql`
    select w.id, w.name, w.plan, w.alert_email, w.time_zone, m.role
    from memberships m join workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}
    order by m.created_at limit 1`;
  return row ? { id: row.id, name: row.name, plan: row.plan, alertEmail: row.alert_email, timeZone: row.time_zone, role: row.role } : undefined;
}

export async function requireWorkspace(): Promise<{ readonly user: User; readonly workspace: Workspace }> {
  const user = await requireUser();
  const workspace = await workspaceFor(user.id);
  if (!workspace) redirect("/login");
  return { user, workspace };
}

const EDIT_ROLES: ReadonlySet<Role> = new Set(["owner", "admin", "member"]);
export const canEdit = (workspace: Workspace): boolean => EDIT_ROLES.has(workspace.role);

/** Fixed-window rate limit kept in Postgres so it holds across restarts. Returns false when over the limit. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - ${windowSeconds} * interval '1 second' then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - ${windowSeconds} * interval '1 second' then now() else rate_limits.window_start end
    returning count`;
  return row.count <= limit;
}

export async function audit(workspaceId: string | null, userId: string | null, action: string, detail: Record<string, unknown> = {}): Promise<void> {
  // postgres.js types json input as its own JSONValue; a plain record of strings and numbers is always valid JSON
  await sql`insert into audit_log (workspace_id, user_id, action, detail, ip) values (${workspaceId}, ${userId}, ${action}, ${sql.json(detail as Parameters<typeof sql.json>[0])}, ${await clientIp()})`;
}
