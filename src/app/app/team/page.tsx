import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Armchair, Building2, CalendarPlus, CircleUser, Clock, Crown, Eye, Hourglass, KeyRound, LogOut, Mail, MailPlus, MoreHorizontal, RefreshCw, Save, Send, ShieldCheck, Trash2, User, UserMinus, Users } from "lucide-react";
import { PAGE_ICON, type LucideIcon } from "@/components/icons";
import { Cell, Prop, Props, Section, Sheet, StatStrip, TitleCell, type Column, type StatItem } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ButtonLink, Field, Notice, buttonClass, inputClass, timeAgo } from "@/components/ui";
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

const MEMBER_COLUMNS: readonly Column[] = [
  { label: "Person", icon: User },
  { label: "Role", icon: ShieldCheck, width: "200px" },
  { label: "Joined", icon: CalendarPlus, width: "200px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "130px" },
];

function MemberRow({ member, workspace, me }: { readonly member: Member; readonly workspace: Workspace; readonly me: string }): ReactNode {
  const self = member.userId === me;
  const ownerOnly = member.role === "owner" && workspace.role !== "owner";
  const editable = canManage(workspace) && !member.fromParent && !ownerOnly;
  return (
    <tr>
      <TitleCell icon={member.fromParent ? Building2 : CircleUser} sub={member.name ? member.email : undefined}>
        <span className="inline-flex flex-wrap items-center gap-2">
          {member.name || member.email}
          {self ? <span className="text-[13px] font-normal text-fg-4">(you)</span> : null}
        </span>
      </TitleCell>
      <Cell>{editable && !self ? <RoleForm member={member} roles={rolesFor(workspace)} /> : <span className={ROLE_CHIP[member.role]}>{ROLE_LABEL[member.role]}</span>}</Cell>
      <Cell muted>{member.fromParent ? `From ${workspace.parentName ?? "the MSP workspace"}` : timeAgo(member.joinedAt)}</Cell>
      <Cell align="right">
        {(editable && !self) || (self && !member.fromParent) ? (
          <form action={removeMember} className="inline-flex">
            <input type="hidden" name="userId" value={member.userId} />
            <button type="submit" className={buttonClass("ghost")}>
              {self ? <LogOut aria-hidden="true" /> : <UserMinus aria-hidden="true" />}
              {self ? "Leave" : "Remove"}
            </button>
          </form>
        ) : null}
      </Cell>
    </tr>
  );
}

const INVITE_COLUMNS: readonly Column[] = [
  { label: "Email", icon: Mail },
  { label: "Role", icon: ShieldCheck, width: "120px" },
  { label: "Sent", icon: Send, width: "200px" },
  { label: "Status", icon: Hourglass, width: "110px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "230px" },
];

function InviteRow({ invite, manage }: { readonly invite: Invite; readonly manage: boolean }): ReactNode {
  return (
    <tr>
      <TitleCell icon={Clock}>{invite.email}</TitleCell>
      <Cell>{ROLE_LABEL[invite.role]}</Cell>
      <Cell muted>
        {timeAgo(invite.createdAt)}
        {invite.invitedBy ? ` by ${invite.invitedBy}` : ""}
      </Cell>
      <Cell>{invite.expired ? <span className="sl-chip sl-chip--critical">Expired</span> : <span className="sl-chip">Waiting</span>}</Cell>
      <Cell align="right">
        {manage ? (
          <div className="inline-flex gap-2">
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
      </Cell>
    </tr>
  );
}

const ROLE_ICON: Readonly<Record<Role, LucideIcon>> = { owner: Crown, admin: ShieldCheck, member: User, viewer: Eye };

function RoleGuide(): ReactNode {
  return (
    <Props>
      {ROLES.map((role) => (
        <Prop key={role} icon={ROLE_ICON[role]} label={ROLE_LABEL[role]}>
          <span className="text-fg-3">{ROLE_TEXT[role]}</span>
        </Prop>
      ))}
    </Props>
  );
}

function InviteForm(): ReactNode {
  return (
    <form action={inviteMember} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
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
      <p className="text-[13px] text-fg-4">The link works for {INVITE_DAYS} days. New people make a password; people with an account just log in.</p>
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
  const stats: readonly StatItem[] = [
    { label: "People", value: members.length, icon: Users },
    { label: "Open invites", value: invites.length, icon: Clock, href: invites.length ? "#invites" : undefined },
    { label: "Seats used", value: `${used} of ${plan.seats}`, icon: Armchair, tone: room ? undefined : "high", sub: `${plan.name} plan, counting open invites` },
  ];
  return (
    <>
      <PageTitle
        title="Team"
        icon={PAGE_ICON.team}
        action={manage && room ? <ButtonLink href="#invite" icon={MailPlus}>Invite someone</ButtonLink> : undefined}
      >
        {workspace.parentId
          ? `People who can open ${workspace.name}. Give your client's staff a viewer seat.`
          : `People who can open ${workspace.name}.${plan.clients ? " They open your client workspaces with the same role." : ""}`}
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      <StatStrip items={stats} />

      <div className="mt-8">
        <Section id="members" icon={Users} title="People" meta={`${members.length} ${members.length === 1 ? "person" : "people"}`}>
          <Sheet columns={MEMBER_COLUMNS} label="People" minWidth="720px">
            {members.map((member) => (
              <MemberRow key={member.userId} member={member} workspace={workspace} me={user.id} />
            ))}
          </Sheet>
        </Section>
      </div>

      {invites.length ? (
        <div className="mt-8">
          <Section id="invites" icon={Clock} title="Open invites" meta={`${invites.length} waiting`}>
            <Sheet columns={INVITE_COLUMNS} label="Open invites" minWidth="820px">
              {invites.map((invite) => (
                <InviteRow key={invite.id} invite={invite} manage={manage} />
              ))}
            </Sheet>
          </Section>
        </div>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {manage && room ? (
            <Section id="invite" icon={MailPlus} title="Invite someone">
              <InviteForm />
            </Section>
          ) : null}
          {manage && !room ? (
            <Notice kind="lamp">
              Your plan has room for {plan.seats} {plan.seats === 1 ? "person" : "people"} per workspace. <Link href="/app/billing" className="sl-link">See plans</Link>
            </Notice>
          ) : null}
          {manage ? null : <Notice>Only owners and admins can invite people or change roles.</Notice>}
        </div>
        <Section icon={KeyRound} title="What each role can do">
          <RoleGuide />
        </Section>
      </div>
    </>
  );
}
