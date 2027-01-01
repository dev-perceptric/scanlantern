// Fixtures for the mobile API tests. They need DATABASE_URL to point at a throwaway database.
import { hashPassword, type Role } from "../src/lib/auth";
import { sql } from "../src/lib/db";
import type { Severity } from "../src/lib/findings";
import type { PlanId } from "../src/lib/plans";

const BASE36 = 36;
/** Drops the "0." from Math.random's base-36 text. */
const PREFIX = 2;
const unique = (): string => Math.random().toString(BASE36).slice(PREFIX);

export const tag = `mobile${Date.now()}${unique()}`;
export const TEST_IP = "192.0.2.44";

export interface Fixture {
  readonly workspaceId: string;
  readonly userId: string;
  readonly targetId: string;
  readonly email: string;
  readonly host: string;
  readonly password: string;
}

export async function addWorkspace(userId: string | null, options: { readonly plan?: PlanId; readonly role?: Role; readonly parentId?: string; readonly name?: string } = {}): Promise<string> {
  const [row] = await sql`insert into workspaces (name, plan, parent_id) values (${`${tag} ${options.name ?? "Co"}`}, ${options.plan ?? "pro"}, ${options.parentId ?? null}) returning id`;
  if (userId) await sql`insert into memberships (workspace_id, user_id, role) values (${row.id}, ${userId}, ${options.role ?? "owner"})`;
  return String(row.id);
}

export async function addTarget(workspaceId: string): Promise<{ readonly id: string; readonly host: string }> {
  const host = `${unique()}.${tag}.example.com`;
  const [row] = await sql`
    insert into targets (workspace_id, host, verify_token, verified_at, consent_at)
    values (${workspaceId}, ${host}, 'tok', now(), now()) returning id`;
  return { id: String(row.id), host };
}

/** A person with a real password, one workspace and one verified target. */
export async function fixture(options: { readonly plan?: PlanId; readonly role?: Role } = {}): Promise<Fixture> {
  const email = `${tag}-${unique()}@example.com`;
  const password = `pass-${unique()}-word`;
  const [user] = await sql`insert into users (email, password_hash) values (${email}, ${await hashPassword(password)}) returning id`;
  const userId = String(user.id);
  const workspaceId = await addWorkspace(userId, options);
  const target = await addTarget(workspaceId);
  return { workspaceId, userId, targetId: target.id, email, host: target.host, password };
}

export async function addFinding(workspaceId: string, targetId: string, fields: { readonly severity?: Severity; readonly status?: string; readonly scanner?: string; readonly title?: string } = {}): Promise<string> {
  const severity = fields.severity ?? "high";
  const [row] = await sql`
    insert into findings (workspace_id, target_id, fingerprint, scanner, severity, scanner_severity, title, status, fix)
    values (${workspaceId}, ${targetId}, ${unique()}, ${fields.scanner ?? "ports"}, ${severity}, ${severity}, ${fields.title ?? "Open port"}, ${fields.status ?? "open"}, ${sql.json({ steps: ["Close it."] })})
    returning id`;
  return String(row.id);
}

export async function addDoneScan(workspaceId: string, targetId: string, daysAgo = 0): Promise<string> {
  const [row] = await sql`
    insert into scans (workspace_id, target_id, trigger, status, created_at, finished_at)
    values (${workspaceId}, ${targetId}, 'manual', 'done', now() - make_interval(days => ${daysAgo}), now() - make_interval(days => ${daysAgo})) returning id`;
  return String(row.id);
}

export function mobileRequest(path: string, options: { readonly token?: string; readonly workspaceId?: string; readonly method?: string; readonly body?: unknown } = {}): Request {
  const headers = new Headers({ "x-forwarded-for": `${TEST_IP}, 10.0.0.1`, "user-agent": "test" });
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.workspaceId) headers.set("x-sl-workspace", options.workspaceId);
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  return new Request(`http://localhost/api/mobile/v1${path}`, { method: options.method ?? "GET", headers, body });
}

/** The second argument Next gives a route with an [id] in its path. */
export const withId = (id: string): { readonly params: Promise<{ readonly id: string }> } => ({ params: Promise.resolve({ id }) });

export async function cleanUp(): Promise<void> {
  await sql`delete from workspaces where name like ${`${tag}%`}`;
  await sql`delete from rate_limits where key like ${`%${tag}%`}`;
  await sql`delete from users where email like ${`${tag}%`}`;
  await sql.end();
}
