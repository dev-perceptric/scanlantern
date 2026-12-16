"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, canManage, pickWorkspace, rateLimit, requireWorkspace, workspacesFor, type User, type Workspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { looksLikeId } from "@/lib/queries";
import { clientCount, createInvite, isInviteRole, ownerCount, seatsUsed, sendInvite, type InviteRole } from "@/lib/teams";

const TEAM = "/app/team";
const CLIENTS = "/app/clients";
const MAX_NAME = 80;
const INVITES_PER_HOUR = 30;
const HOUR_SECONDS = 3600;
const MAX_EMAIL = 254;

function fail(path: string, error: string): never {
  redirect(`${path}?${new URLSearchParams({ error }).toString()}`);
}

function done(path: string, ok: string): never {
  revalidatePath(path);
  redirect(`${path}?ok=${ok}`);
}

const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

/** The signed-in person and workspace, when they may manage its team. */
async function manager(path: string): Promise<{ readonly user: User; readonly workspace: Workspace }> {
  const session = await requireWorkspace();
  if (!canManage(session.workspace)) fail(path, "Only owners and admins can do that.");
  return session;
}

// ---------- Switching ----------

/** Opens another workspace the person can reach, then goes to its overview. */
export async function switchWorkspace(form: FormData): Promise<void> {
  const { user } = await requireWorkspace();
  const id = text(form, "workspaceId");
  const target = (await workspacesFor(user.id)).find((workspace) => workspace.id === id);
  if (!target) fail("/app", "You can't open that workspace.");
  await pickWorkspace(target.id);
  revalidatePath("/app", "layout");
  redirect(text(form, "next") === CLIENTS ? CLIENTS : "/app");
}

// ---------- Invites ----------

const emailFrom = (form: FormData): string | null => {
  const parsed = z.email().max(MAX_EMAIL).safeParse(text(form, "email").toLowerCase());
  return parsed.success ? parsed.data : null;
};

/** Checks room on the plan, makes the invite and emails it. Returns false when the email didn't go out. */
async function invite(workspace: Workspace, user: User, email: string, role: InviteRole, path: string): Promise<boolean> {
  const plan = planFor(workspace.plan);
  if ((await seatsUsed(workspace.id)) >= plan.seats) fail(path, `The ${plan.name} plan has room for ${plan.seats} ${plan.seats === 1 ? "person" : "people"} per workspace, counting open invites.`);
  const [member] = await sql`select 1 from memberships m join users u on u.id = m.user_id where m.workspace_id = ${workspace.id} and u.email = ${email}`;
  if (member) fail(path, `${email} is already in this workspace.`);
  if (!(await rateLimit(`invite:${workspace.id}`, INVITES_PER_HOUR, HOUR_SECONDS))) fail(path, "That's a lot of invites. Try again in an hour.");
  const token = await createInvite(workspace.id, email, role, user.id);
  await audit(workspace.id, user.id, "team.invite", { email, role });
  return sendInvite(token, { workspaceId: workspace.id, workspaceName: workspace.name, email, role, from: user.name || user.email });
}

export async function inviteMember(form: FormData): Promise<void> {
  const { user, workspace } = await manager(TEAM);
  const email = emailFrom(form);
  if (!email) fail(TEAM, "Use a real email address.");
  const role = text(form, "role");
  if (!isInviteRole(role)) fail(TEAM, "Pick a role.");
  const sent = await invite(workspace, user, email, role, TEAM);
  done(TEAM, sent ? "invited" : "invited_unsent");
}

async function ownInvite(form: FormData, workspaceId: string): Promise<{ readonly email: string; readonly role: InviteRole }> {
  const id = text(form, "inviteId");
  const [row] = await sql`select email, role from invites where id = ${id} and workspace_id = ${workspaceId} and accepted_at is null`;
  if (!row || !isInviteRole(String(row.role))) fail(TEAM, "That invite is gone.");
  return { email: String(row.email), role: row.role as InviteRole }; // checked by isInviteRole above
}

/** Sends a new link. The old one stops working, since only one open invite per email is kept. */
export async function resendInvite(form: FormData): Promise<void> {
  const { user, workspace } = await manager(TEAM);
  const { email, role } = await ownInvite(form, workspace.id);
  if (!(await rateLimit(`invite:${workspace.id}`, INVITES_PER_HOUR, HOUR_SECONDS))) fail(TEAM, "That's a lot of invites. Try again in an hour.");
  const token = await createInvite(workspace.id, email, role, user.id);
  const sent = await sendInvite(token, { workspaceId: workspace.id, workspaceName: workspace.name, email, role, from: user.name || user.email });
  done(TEAM, sent ? "resent" : "invited_unsent");
}

export async function revokeInvite(form: FormData): Promise<void> {
  const { user, workspace } = await manager(TEAM);
  const { email } = await ownInvite(form, workspace.id);
  await sql`delete from invites where id = ${text(form, "inviteId")} and workspace_id = ${workspace.id}`;
  await audit(workspace.id, user.id, "team.invite_revoke", { email });
  done(TEAM, "revoked");
}

// ---------- Members ----------

async function directMember(form: FormData, workspaceId: string): Promise<{ readonly userId: string; readonly role: string; readonly email: string }> {
  const userId = text(form, "userId");
  const [row] = looksLikeId(userId)
    ? await sql`select m.role, u.email from memberships m join users u on u.id = m.user_id where m.workspace_id = ${workspaceId} and m.user_id = ${userId}`
    : [];
  if (!row) fail(TEAM, "That person isn't in this workspace.");
  return { userId, role: String(row.role), email: String(row.email) };
}

/** Owners can give or take the owner role. Admins can change members and viewers. The last owner stays an owner. */
export async function changeRole(form: FormData): Promise<void> {
  const { user, workspace } = await manager(TEAM);
  const member = await directMember(form, workspace.id);
  const role = text(form, "role");
  if (role !== "owner" && !isInviteRole(role)) fail(TEAM, "Pick a role.");
  const ownerChange = role === "owner" || member.role === "owner";
  if (ownerChange && workspace.role !== "owner") fail(TEAM, "Only an owner can give or take the owner role.");
  if (member.role === "owner" && role !== "owner" && (await ownerCount(workspace.id)) <= 1) fail(TEAM, "Make someone else an owner first. A workspace always needs one.");
  await sql`update memberships set role = ${role} where workspace_id = ${workspace.id} and user_id = ${member.userId}`;
  await audit(workspace.id, user.id, "team.role", { email: member.email, from: member.role, to: role });
  done(TEAM, "role");
}

/** Removes someone, or lets a person leave. Only owners remove owners, and the last owner can't go. */
export async function removeMember(form: FormData): Promise<void> {
  const { user, workspace } = await requireWorkspace();
  const member = await directMember(form, workspace.id);
  const leaving = member.userId === user.id;
  if (!leaving && !canManage(workspace)) fail(TEAM, "Only owners and admins can remove people.");
  if (!leaving && member.role === "owner" && workspace.role !== "owner") fail(TEAM, "Only an owner can remove an owner.");
  if (member.role === "owner" && (await ownerCount(workspace.id)) <= 1) fail(TEAM, "A workspace always needs an owner. Make someone else an owner first.");
  await sql`delete from memberships where workspace_id = ${workspace.id} and user_id = ${member.userId}`;
  await sql`update sessions set workspace_id = null where user_id = ${member.userId} and workspace_id = ${workspace.id}`;
  await audit(workspace.id, user.id, leaving ? "team.leave" : "team.remove", { email: member.email });
  if (leaving) redirect("/app");
  done(TEAM, "removed");
}

// ---------- Client workspaces ----------

/** Adds a client workspace under this MSP workspace, with an alert email to the person who made it and, if given, an invite for the client. */
export async function createClient(form: FormData): Promise<void> {
  const { user, workspace } = await manager(CLIENTS);
  if (workspace.parentId) fail(CLIENTS, "Client workspaces are made from the MSP workspace.");
  const plan = planFor(workspace.plan);
  if (!plan.clients) fail(CLIENTS, "Client workspaces come with the MSP plan.");
  if ((await clientCount(workspace.id)) >= plan.clients) fail(CLIENTS, `Your plan holds up to ${plan.clients} client workspaces.`);
  const name = text(form, "name").slice(0, MAX_NAME);
  if (!name) fail(CLIENTS, "Give the client a name.");
  const contact = text(form, "email") ? emailFrom(form) : null;
  if (text(form, "email") && !contact) fail(CLIENTS, "Use a real email address for the client contact, or leave it empty.");
  const [client] = await sql`
    insert into workspaces (name, plan, parent_id, time_zone) values (${name}, ${workspace.plan}, ${workspace.id}, ${workspace.timeZone}) returning id`;
  const clientId = String(client.id);
  await sql`
    insert into alert_channels (workspace_id, kind, name, address, events, min_severity, created_by)
    values (${clientId}, 'email', 'Alert email', ${user.email}, ${["finding.new", "subdomain.new"]}, 'high', ${user.id})`;
  await audit(workspace.id, user.id, "client.add", { client: clientId, name });
  const sent = contact ? await invite({ ...workspace, id: clientId, name, parentId: workspace.id, parentName: workspace.name }, user, contact, "viewer", CLIENTS) : true;
  done(CLIENTS, sent ? "added" : "added_unsent");
}

/** Deletes a client workspace and everything in it. The name must be typed to confirm. */
export async function removeClient(form: FormData): Promise<void> {
  const { user, workspace } = await manager(CLIENTS);
  if (workspace.role !== "owner") fail(CLIENTS, "Only an owner can remove a client workspace.");
  const id = text(form, "clientId");
  const [client] = looksLikeId(id) ? await sql`select name from workspaces where id = ${id} and parent_id = ${workspace.id}` : [];
  if (!client) fail(CLIENTS, "That client is gone.");
  if (text(form, "confirm") !== String(client.name)) fail(CLIENTS, `Type ${String(client.name)} exactly to remove it.`);
  await sql`delete from workspaces where id = ${id}`;
  await audit(workspace.id, user.id, "client.remove", { client: id, name: String(client.name) });
  done(CLIENTS, "removed");
}
