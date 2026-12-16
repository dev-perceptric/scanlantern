import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Clock, LogOut, MailPlus, RefreshCw, Save, Trash2, UserMinus, Users } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, Notice, SectionTitle, buttonClass, inputClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { ROLES, ROLE_LABEL, ROLE_TEXT, canManage, requireWorkspace, type Role, type Workspace } from "@/lib/auth";
import { planFor } from "@/lib/plans";
import { INVITE_DAYS, INVITE_ROLES, listInvites, listMembers, seatsUsed, type Invite, type Member } from "@/lib/teams";
import { changeRole, inviteMember, removeMember, resendInvite, revokeInvite } from "../team-actions";

export const metadata: Metadata = { title: "Team" };

const OK_TEXT: Readonly<Record<string, string>> = {
  invited: `Invite sent. It works for ${INVITE_DAYS} days.`,
  invited_unsent: "Invite made, but the email didn't go out. Email sending isn't set up yet.",
  resent: "New invite link sent. The old link no longer works.",
  revoked: "Invite cancelled.",
  role: "Role changed.",
  removed: "Removed from the workspace.",
};

const ROLE_CHIP: Readonly<Record<Role, string>> = { owner: "sl-chip sl-chip--lamp", admin: "sl-chip sl-chip--high", member: "sl-chip", viewer: "sl-chip sl-chip--low" };

/** Roles the signed-in person may hand out: only owners make owners. */
const rolesFor = (workspace: Workspace): readonly Role[] => (workspace.role === "owner" ? ROLES : INVITE_ROLES);

function RoleForm({ member, roles }: { readonly member: Member; readonly roles: readonly Role[] }): ReactNode {
  return (
    <form action={changeRole} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={member.userId} />
      <select name="role" defaultValue={member.role} aria-label={`Role for ${member.email}`} className={`${inputClass} w-32 py-1.5 text-sm`}>
        {roles.map((role) => (
          <option key={role} value={role}>{ROLE_LABEL[role]}</option>
        ))}
      </select>
      <button type="submit" className={buttonClass("ghost")} title="Save role" aria-label={`Save role for ${member.email}`}>
        <Save aria-hidden="true" />
      </button>
    </form>
  );
}

function MemberRow({ member, workspace, me }: { readonly member: Member; readonly workspace: Workspace; readonly me: string }): ReactNode {
  const self = member.userId === me;
  const ownerOnly = member.role === "owner" && workspace.role !== "owner";
  const editable = canManage(workspace) && !member.fromParent && !ownerOnly;
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-fg-1">
          {member.name || member.email}
          {self ? <span className="text-sm font-normal text-fg-4">(you)</span> : null}
        </span>
        <span className="block text-sm text-fg-4">
          {member.name ? `${member.email}. ` : ""}
          {member.fromParent ? `Comes in from ${workspace.parentName ?? "the MSP workspace"}, where this is managed.` : `Joined ${timeAgo(member.joinedAt)}.`}
        </span>
      </span>
      {editable && !self ? <RoleForm member={member} roles={rolesFor(workspace)} /> : <span className={ROLE_CHIP[member.role]}>{ROLE_LABEL[member.role]}</span>}
      {(editable && !self) || (self && !member.fromParent) ? (
        <form action={removeMember}>
          <input type="hidden" name="userId" value={member.userId} />
          <button type="submit" className={buttonClass("ghost")}>
            {self ? <LogOut aria-hidden="true" /> : <UserMinus aria-hidden="true" />}
            {self ? "Leave" : "Remove"}
          </button>
        </form>
      ) : null}
    </li>
  );
}

function InviteRow({ invite, manage }: { readonly invite: Invite; readonly manage: boolean }): ReactNode {
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
      <Clock size={16} aria-hidden="true" className="hidden shrink-0 text-fg-4 sm:block" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-fg-1">{invite.email}</span>
        <span className="block text-sm text-fg-4">
          {ROLE_LABEL[invite.role]}. {invite.expired ? "The link has expired." : `Sent ${timeAgo(invite.createdAt)}${invite.invitedBy ? ` by ${invite.invitedBy}` : ""}.`}
        </span>
      </span>
      {invite.expired ? <span className="sl-chip sl-chip--critical">Expired</span> : <span className="sl-chip">Waiting</span>}
      {manage ? (
        <div className="flex gap-2">
          <form action={resendInvite}>
            <input type="hidden" name="inviteId" value={invite.id} />
            <button type="submit" className={buttonClass("ghost")}><RefreshCw aria-hidden="true" />Send again</button>
          </form>
          <form action={revokeInvite}>
            <input type="hidden" name="inviteId" value={invite.id} />
            <button type="submit" className={buttonClass("ghost")}><Trash2 aria-hidden="true" />Cancel</button>
          </form>
        </div>
      ) : null}
    </li>
  );
}

function InviteForm(): ReactNode {
  return (
    <form action={inviteMember} className={`space-y-5 p-5 ${panelClass}`}>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field label="Email">
          <input name="email" type="email" required placeholder="name@company.com" className={inputClass} />
        </Field>
        <Field label="Role">
          <select name="role" defaultValue="member" className={inputClass}>
            {INVITE_ROLES.map((role) => (
              <option key={role} value={role}>{ROLE_LABEL[role]}</option>
            ))}
          </select>
        </Field>
      </div>
      <ul className="grid gap-1 text-sm text-fg-4 sm:grid-cols-2">
        {ROLES.map((role) => (
          <li key={role}><span className="font-semibold text-fg-2">{ROLE_LABEL[role]}:</span> {ROLE_TEXT[role]}</li>
        ))}
      </ul>
      <button type="submit" className={buttonClass("primary")}>
        <MailPlus aria-hidden="true" />
        Send invite
      </button>
    </form>
  );
}

export default async function TeamPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  const raw = await searchParams;
  const manage = canManage(workspace);
  const plan = planFor(workspace.plan);
  const [members, invites, used] = await Promise.all([listMembers(workspace.id), listInvites(workspace.id), seatsUsed(workspace.id)]);
  const room = used < plan.seats;
  return (
    <>
      <PageTitle title="Team" icon={PAGE_ICON.team}>
        {workspace.parentId
          ? `People who can open ${workspace.name}. Give your client's staff a viewer seat so they can see results and reports.`
          : `People who can open ${workspace.name}. ${plan.clients ? "Everyone here can also open your client workspaces, with the same role." : ""}`}
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />

      <section id="members" className="mb-12">
        <SectionTitle icon={Users}>People</SectionTitle>
        <ul className={rowsClass}>
          {members.map((member) => (
            <MemberRow key={member.userId} member={member} workspace={workspace} me={user.id} />
          ))}
        </ul>
        <p className="mt-3 text-sm text-fg-4">
          {used} of {plan.seats} {plan.seats === 1 ? "seat" : "seats"} used on the {plan.name} plan, counting open invites.
        </p>
      </section>

      {invites.length ? (
        <section id="invites" className="mb-12">
          <SectionTitle icon={Clock}>Open invites</SectionTitle>
          <ul className={rowsClass}>
            {invites.map((invite) => (
              <InviteRow key={invite.id} invite={invite} manage={manage} />
            ))}
          </ul>
        </section>
      ) : null}

      {manage && room ? (
        <section id="invite" className="mb-12">
          <SectionTitle icon={MailPlus}>Invite someone</SectionTitle>
          <p className="mb-4 max-w-2xl text-sm text-fg-3">They get an email with a link that works for {INVITE_DAYS} days. New people make a password; people with an account just log in.</p>
          <InviteForm />
        </section>
      ) : null}
      {manage && !room ? (
        <Notice kind="lamp">
          Your plan has room for {plan.seats} {plan.seats === 1 ? "person" : "people"} per workspace. <Link href="/app/billing" className="sl-link">See plans</Link>
        </Notice>
      ) : null}
      {manage ? null : <Notice>Only owners and admins can invite people or change roles.</Notice>}
    </>
  );
}
