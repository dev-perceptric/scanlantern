import { cookies, headers } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { hash, verify } from "@node-rs/argon2";
import { sql } from "./db";
import { randomToken, sha256 } from "./crypto";

const COOKIE = "sl_session";
const SESSION_DAYS = 30;
const PENDING_2FA_MINUTES = 10;
const DAY_SECONDS = 86_400;
const MINUTE_SECONDS = 60;

export const ROLES = ["owner", "admin", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (value: string): value is Role => ROLES.some((role) => role === value);

export const ROLE_LABEL: Readonly<Record<Role, string>> = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" };
export const ROLE_TEXT: Readonly<Record<Role, string>> = {
  owner: "Everything, including billing and removing the workspace.",
  admin: "Everything except removing owners.",
  member: "Adds targets, runs scans and works on findings.",
  viewer: "Sees results and reports. Changes nothing.",
};

export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly totpEnabled: boolean;
  /** ScanLantern staff, who can open /admin. */
  readonly isAdmin: boolean;
}

export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly plan: string;
  readonly alertEmail: string | null;
  /** The time zone last picked for a schedule, or null before the first pick. */
  readonly timeZone: string | null;
  readonly role: Role;
  /** Set for a client workspace: the MSP workspace it sits under. */
  readonly parentId: string | null;
  readonly parentName: string | null;
  /** True when the role comes from the MSP workspace, not from a membership here. */
  readonly inherited: boolean;
  /** Set when ScanLantern staff suspended the workspace: why, in their words. */
  readonly suspendedReason: string | null;
  readonly suspended: boolean;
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
export async function startSession(userId: string, pending2fa: boolean, workspaceId: string | null = null): Promise<void> {
  const token = randomToken();
  const ttl = pending2fa ? PENDING_2FA_MINUTES * MINUTE_SECONDS : SESSION_DAYS * DAY_SECONDS;
  const h = await headers();
  await sql`
    insert into sessions (id, user_id, pending_2fa, ip, user_agent, expires_at, workspace_id)
    values (${sha256(token)}, ${userId}, ${pending2fa}, ${await clientIp()}, ${h.get("user-agent") ?? ""}, now() + ${ttl} * interval '1 second', ${workspaceId})`;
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
  /** The workspace picked in the switcher, if any. */
  readonly workspaceId: string | null;
  /** Set while staff view a customer's workspace, read-only. */
  readonly viewAs: string | null;
}

export async function getSession(): Promise<SessionRow | undefined> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return undefined;
  const [row] = await sql`
    select u.id, u.email, u.name, u.totp_enabled, u.is_admin, s.pending_2fa, s.workspace_id, s.view_as
    from sessions s join users u on u.id = s.user_id
    where s.id = ${sha256(token)} and s.kind = 'web' and s.expires_at > now()`;
  if (!row) return undefined;
  const isAdmin = Boolean(row.is_admin);
  return {
    user: { id: row.id, email: row.email, name: row.name, totpEnabled: row.totp_enabled, isAdmin },
    pending2fa: row.pending_2fa,
    workspaceId: row.workspace_id ? String(row.workspace_id) : null,
    viewAs: isAdmin && row.view_as ? String(row.view_as) : null,
  };
}

/** Sets or clears the workspace staff are viewing as. The caller checks the user is staff. */
export async function setViewAs(workspaceId: string | null): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) await sql`update sessions set view_as = ${workspaceId} where id = ${sha256(token)}`;
}

/** Next marks a server action request with this header. */
const ACTION_HEADER = "next-action";

/** Viewing as a customer is read-only: any server action is refused before it can change something. */
async function refuseActionWhileViewing(session: SessionRow): Promise<void> {
  if (!session.viewAs) return;
  if ((await headers()).get(ACTION_HEADER)) throw new Error("You're viewing this workspace as staff, read-only. Stop viewing to make changes.");
}

const VIEW_LOG_GAP = "1 minute";

/** Once per request (React cache): writes each page staff open while viewing as a customer to that workspace's audit log, at most once a minute per page. */
const logView = cache(async (userId: string, email: string, workspaceId: string): Promise<void> => {
  const path = (await headers()).get(PATH_HEADER) ?? "";
  await sql`
    insert into audit_log (workspace_id, user_id, action, detail, ip)
    select ${workspaceId}, ${userId}, 'admin.view', ${sql.json({ path, email })}, ${await clientIp()}
    where not exists (
      select 1 from audit_log where workspace_id = ${workspaceId} and user_id = ${userId} and action = 'admin.view'
        and detail->>'path' = ${path} and created_at > now() - ${VIEW_LOG_GAP}::interval)`;
});

/** The middleware copies the page path into this request header, so server code can log it. */
export const PATH_HEADER = "x-sl-path";

/** Where to go after logging in: only our own app and invite pages, never another site. */
export function safeNext(value: string | null | undefined): string {
  const path = String(value ?? "");
  const ours = path.startsWith("/app") || path.startsWith("/invite/");
  return ours && !path.includes("//") && !path.includes("\\") ? path : "/app";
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
  await refuseActionWhileViewing(session);
  return session.user;
}

const toWorkspace = (row: Record<string, unknown>): Workspace => ({
  id: String(row.id),
  name: String(row.name),
  plan: String(row.plan),
  alertEmail: row.alert_email ? String(row.alert_email) : null,
  timeZone: row.time_zone ? String(row.time_zone) : null,
  role: isRole(String(row.role)) ? (row.role as Role) : "viewer", // narrowed by isRole
  parentId: row.parent_id ? String(row.parent_id) : null,
  parentName: row.parent_name ? String(row.parent_name) : null,
  inherited: Boolean(row.inherited),
  suspended: Boolean(row.suspended_at),
  suspendedReason: row.suspended_at ? String(row.suspended_reason ?? "") : null,
});

/**
 * Every workspace the user can open: their memberships, plus the client workspaces under a workspace they belong to.
 * When both give a role, the stronger one wins. MSP workspaces come first, each followed by its clients.
 */
export async function workspacesFor(userId: string): Promise<readonly Workspace[]> {
  const rows = await sql`
    select w.id, w.name, w.plan, w.alert_email, w.time_zone, w.parent_id, p.name as parent_name, w.suspended_at, w.suspended_reason,
           (select role from unnest(array[m.role, pm.role]) as role where role is not null
            order by array_position(${[...ROLES]}::text[], role) limit 1) as role,
           m.role is null as inherited
    from workspaces w
    left join workspaces p on p.id = w.parent_id
    left join memberships m on m.workspace_id = w.id and m.user_id = ${userId}
    left join memberships pm on pm.workspace_id = w.parent_id and pm.user_id = ${userId}
    where m.user_id is not null or pm.user_id is not null
    order by coalesce(p.name, w.name), coalesce(w.parent_id, w.id), w.parent_id nulls first, w.name`;
  return rows.map(toWorkspace);
}

/** The workspace the session picked, if the user can still open it. Otherwise the first one they joined. */
export async function workspaceFor(userId: string, picked: string | null = null): Promise<Workspace | undefined> {
  const all = await workspacesFor(userId);
  const chosen = picked ? all.find((workspace) => workspace.id === picked) : undefined;
  if (chosen) return chosen;
  const [first] = await sql`select workspace_id from memberships where user_id = ${userId} order by created_at limit 1`;
  return all.find((workspace) => workspace.id === String(first?.workspace_id)) ?? all[0];
}

/** Any workspace by id, as a viewer: what staff see when they view as a customer. */
async function workspaceAsViewer(workspaceId: string): Promise<Workspace | undefined> {
  const [row] = await sql`
    select w.id, w.name, w.plan, w.alert_email, w.time_zone, w.parent_id, p.name as parent_name, w.suspended_at, w.suspended_reason,
      'viewer' as role, false as inherited
    from workspaces w left join workspaces p on p.id = w.parent_id where w.id = ${workspaceId}`;
  return row ? toWorkspace(row) : undefined;
}

export interface WorkspaceSession {
  readonly user: User;
  readonly workspace: Workspace;
  /** True while staff view this workspace as a customer. Everything is read-only then. */
  readonly viewing: boolean;
}

export async function requireWorkspace(): Promise<WorkspaceSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.pending2fa) redirect("/login/2fa");
  await refuseActionWhileViewing(session);
  const viewed = session.viewAs ? await workspaceAsViewer(session.viewAs) : undefined;
  if (viewed) {
    await logView(session.user.id, session.user.email, viewed.id); // cached, so the layout and page log one view
    return { user: session.user, workspace: viewed, viewing: true };
  }
  const workspace = await workspaceFor(session.user.id, session.workspaceId);
  if (!workspace) redirect("/welcome");
  return { user: session.user, workspace, viewing: false };
}

/** Points this login session at another workspace. The caller checks the user can open it. */
export async function pickWorkspace(workspaceId: string): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) await sql`update sessions set workspace_id = ${workspaceId} where id = ${sha256(token)}`;
}

/** Owners and admins manage the team, clients and billing. */
export const canManage = (workspace: Workspace): boolean => workspace.role === "owner" || workspace.role === "admin";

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

/** Writes to the audit log. API routes pass the IP they read from the request; otherwise it comes from Next's request headers. */
export async function audit(workspaceId: string | null, userId: string | null, action: string, detail: Record<string, unknown> = {}, ip?: string): Promise<void> {
  // postgres.js types json input as its own JSONValue; a plain record of strings and numbers is always valid JSON
  await sql`insert into audit_log (workspace_id, user_id, action, detail, ip) values (${workspaceId}, ${userId}, ${action}, ${sql.json(detail as Parameters<typeof sql.json>[0])}, ${ip ?? (await clientIp())})`;
}
