// Team members, invites and MSP client workspaces.
import { ROLE_LABEL, isRole, type Role } from "./auth";
import { randomToken, sha256 } from "./crypto";
import { sql } from "./db";
import { appUrl, sendMessage, type EmailBrand } from "./email";
import { SEVERITIES, type Severity } from "./findings";
import { brandFor } from "./reports";

export const INVITE_DAYS = 7;
export const INVITE_ROLES = ["admin", "member", "viewer"] as const satisfies readonly Role[];
export type InviteRole = (typeof INVITE_ROLES)[number];
export const isInviteRole = (value: string): value is InviteRole => INVITE_ROLES.some((role) => role === value);

const roleOf = (value: unknown): Role => (isRole(String(value)) ? (value as Role) : "viewer"); // narrowed by isRole

// ---------- Targets across an MSP and its clients ----------

/** Targets in the MSP workspace and all its clients, since they share one plan. For a workspace with no clients, just its own. */
export async function familyTargetCount(workspaceId: string): Promise<number> {
  const [row] = await sql`
    with root as (select coalesce(parent_id, id) as id from workspaces where id = ${workspaceId})
    select count(*)::int as count from targets
    where workspace_id in (select id from workspaces where id = (select id from root) or parent_id = (select id from root))`;
  return Number(row?.count ?? 0);
}

// ---------- Members ----------

export interface Member {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: Role;
  readonly joinedAt: Date;
  /** True for MSP staff who can open this client through the MSP workspace. They are managed there. */
  readonly fromParent: boolean;
}

export async function listMembers(workspaceId: string): Promise<readonly Member[]> {
  const rows = await sql`
    select u.id, u.email, u.name, m.role, m.created_at, false as from_parent
    from memberships m join users u on u.id = m.user_id where m.workspace_id = ${workspaceId}
    union all
    select u.id, u.email, u.name, m.role, m.created_at, true
    from workspaces w join memberships m on m.workspace_id = w.parent_id join users u on u.id = m.user_id
    where w.id = ${workspaceId} and not exists (select 1 from memberships d where d.workspace_id = w.id and d.user_id = u.id)
    order by from_parent, created_at`;
  return rows.map((row) => ({
    userId: String(row.id),
    email: String(row.email),
    name: String(row.name ?? ""),
    role: roleOf(row.role),
    joinedAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
    fromParent: Boolean(row.from_parent),
  }));
}

/** People in the workspace plus open invites. MSP staff who come in from above don't count. */
export async function seatsUsed(workspaceId: string): Promise<number> {
  const [row] = await sql`
    select (select count(*) from memberships where workspace_id = ${workspaceId})
         + (select count(*) from invites where workspace_id = ${workspaceId} and accepted_at is null and expires_at > now()) as used`;
  return Number(row?.used ?? 0);
}

/** How many owners the workspace has. It must always keep one. */
export async function ownerCount(workspaceId: string): Promise<number> {
  const [row] = await sql`select count(*)::int as count from memberships where workspace_id = ${workspaceId} and role = 'owner'`;
  return Number(row?.count ?? 0);
}

// ---------- Invites ----------

export interface Invite {
  readonly id: string;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly email: string;
  readonly role: InviteRole;
  readonly invitedBy: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly expired: boolean;
}

const toInvite = (row: Record<string, unknown>): Invite => ({
  id: String(row.id),
  workspaceId: String(row.workspace_id),
  workspaceName: String(row.workspace_name ?? ""),
  email: String(row.email),
  role: INVITE_ROLES.find((role) => role === row.role) ?? "viewer",
  invitedBy: row.invited_by_email ? String(row.invited_by_email) : null,
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
  expiresAt: row.expires_at instanceof Date ? row.expires_at : new Date(String(row.expires_at)),
  expired: Boolean(row.expired),
});

const INVITE_COLUMNS = sql`i.id, i.workspace_id, w.name as workspace_name, i.email, i.role, u.email as invited_by_email, i.created_at, i.expires_at, i.expires_at <= now() as expired`;

export async function listInvites(workspaceId: string): Promise<readonly Invite[]> {
  const rows = await sql`
    select ${INVITE_COLUMNS} from invites i join workspaces w on w.id = i.workspace_id left join users u on u.id = i.invited_by
    where i.workspace_id = ${workspaceId} and i.accepted_at is null order by i.created_at desc`;
  return rows.map(toInvite);
}

/** An open invite from its emailed token. Expired ones come back too, so the page can say so. */
export async function findInvite(token: string): Promise<Invite | undefined> {
  if (!token) return undefined;
  const [row] = await sql`
    select ${INVITE_COLUMNS} from invites i join workspaces w on w.id = i.workspace_id left join users u on u.id = i.invited_by
    where i.id = ${sha256(token)} and i.accepted_at is null`;
  return row ? toInvite(row) : undefined;
}

/** Makes a fresh invite, replacing any open one for the same email. Returns the token, which only the email carries. */
export async function createInvite(workspaceId: string, email: string, role: InviteRole, invitedBy: string): Promise<string> {
  const token = randomToken();
  await sql.begin(async (tx) => {
    await tx`delete from invites where workspace_id = ${workspaceId} and email = ${email} and accepted_at is null`;
    await tx`
      insert into invites (id, workspace_id, email, role, invited_by, expires_at)
      values (${sha256(token)}, ${workspaceId}, ${email}, ${role}, ${invitedBy}, now() + make_interval(days => ${INVITE_DAYS}))`;
  });
  return token;
}

export const inviteUrl = (token: string): string => appUrl(`/invite/${token}`);

/** Emails the invite. A client workspace under an MSP uses the MSP's branding when its plan allows it. */
export async function sendInvite(token: string, input: { readonly workspaceId: string; readonly workspaceName: string; readonly email: string; readonly role: InviteRole; readonly from: string }): Promise<boolean> {
  const brand = await brandFor(input.workspaceId);
  const emailBrand: EmailBrand | undefined = brand.whiteLabel ? { name: brand.company, color: brand.color, hideUs: brand.hideUs } : undefined;
  const product = emailBrand?.name ?? "ScanLantern";
  return sendMessage({
    to: input.email,
    subject: `${input.from} invited you to ${input.workspaceName} on ${product}`,
    heading: `Join ${input.workspaceName}`,
    lines: [
      `${input.from} invited you to the ${input.workspaceName} workspace as ${ROLE_LABEL[input.role].toLowerCase()}.`,
      `There you can see security scan results for ${input.workspaceName}: what's open to the internet, what's wrong, and how to fix it.`,
    ],
    action: { label: "Accept the invite", url: inviteUrl(token) },
    footnote: `The link works for ${INVITE_DAYS} days. If you weren't expecting it, ignore this email.`,
    brand: emailBrand,
  });
}

/** Adds the user to the invite's workspace and closes the invite. A person already in the workspace keeps their role. */
export async function acceptInvite(invite: Invite, userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`insert into memberships (workspace_id, user_id, role) values (${invite.workspaceId}, ${userId}, ${invite.role}) on conflict do nothing`;
    await tx`update invites set accepted_at = now() where id = ${invite.id}`;
  });
}

// ---------- Client workspaces ----------

export interface ClientSummary {
  readonly id: string;
  readonly name: string;
  readonly targets: number;
  readonly open: Readonly<Record<Severity, number>>;
  readonly lastScanAt: Date | null;
  readonly people: number;
  readonly createdAt: Date;
}

export async function listClients(parentId: string): Promise<readonly ClientSummary[]> {
  const rows = await sql`
    select w.id, w.name, w.created_at,
      (select count(*)::int from targets t where t.workspace_id = w.id) as targets,
      (select coalesce(jsonb_object_agg(severity, n), '{}'::jsonb) from (
         select severity, count(*)::int as n from findings f where f.workspace_id = w.id and f.status = 'open' group by severity) s) as open,
      (select max(finished_at) from scans s where s.workspace_id = w.id) as last_scan,
      (select count(*)::int from memberships m where m.workspace_id = w.id) as people
    from workspaces w where w.parent_id = ${parentId} order by lower(w.name)`;
  return rows.map((row) => {
    const open = (row.open ?? {}) as Record<string, number>; // built by jsonb_object_agg above
    return {
      id: String(row.id),
      name: String(row.name),
      targets: Number(row.targets),
      open: Object.fromEntries(SEVERITIES.map((severity) => [severity, Number(open[severity] ?? 0)])) as Record<Severity, number>, // every severity is filled in
      lastScanAt: row.last_scan instanceof Date ? row.last_scan : null,
      people: Number(row.people),
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
    };
  });
}

export async function clientCount(parentId: string): Promise<number> {
  const [row] = await sql`select count(*)::int as count from workspaces where parent_id = ${parentId}`;
  return Number(row?.count ?? 0);
}
