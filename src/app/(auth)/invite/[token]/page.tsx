import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowLeftRight, CircleX, LogIn, UserPlus, Users } from "lucide-react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { ROLE_LABEL, ROLE_TEXT, getSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import { findInvite, type Invite } from "@/lib/teams";
import { AuthShell, param, type SearchParams } from "../../AuthShell";
import { acceptInviteAction, joinByInvite, logOut } from "../../actions";

export const metadata: Metadata = { title: "Join a workspace", robots: { index: false }, referrer: "no-referrer" };

const MIN_PASSWORD = 10;

function Summary({ invite }: { readonly invite: Invite }): ReactNode {
  return (
    <p className="mb-6 text-fg-2">
      {invite.invitedBy ? `${invite.invitedBy} invited you` : "You're invited"} to <span className="font-semibold text-fg-1">{invite.workspaceName}</span> as {ROLE_LABEL[invite.role].toLowerCase()}. {ROLE_TEXT[invite.role]}
    </p>
  );
}

function JoinForm({ invite, token }: { readonly invite: Invite; readonly token: string }): ReactNode {
  return (
    <form action={joinByInvite} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <Field label="Email">
        <input value={invite.email} readOnly className={`${inputClass} text-fg-3`} aria-readonly="true" />
      </Field>
      <Field label="Your name">
        <input name="name" autoComplete="name" className={inputClass} />
      </Field>
      <Field label="Password" hint={`At least ${MIN_PASSWORD} characters.`}>
        <input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required className={inputClass} />
      </Field>
      <button type="submit" className={`${buttonClass("primary")} w-full`}>
        <UserPlus aria-hidden="true" />
        Join {invite.workspaceName}
      </button>
    </form>
  );
}

export default async function InvitePage({ params, searchParams }: { readonly params: Promise<{ readonly token: string }>; readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { token } = await params;
  const query = await searchParams;
  const invite = await findInvite(token);
  if (!invite || invite.expired) {
    return (
      <AuthShell title="This invite doesn't work" icon={CircleX}>
        <p className="text-fg-2">{invite ? "The link has expired." : "The link was already used, was cancelled, or isn't complete."} Ask the person who invited you to send a new one.</p>
        <p className="mt-6"><Link href="/login" className="sl-link">Go to log in</Link></p>
      </AuthShell>
    );
  }
  const page = `/invite/${token}`;
  const session = await getSession();
  if (session && !session.pending2fa) {
    const matches = session.user.email === invite.email;
    return (
      <AuthShell title={`Join ${invite.workspaceName}`} icon={Users} error={param(query.error)}>
        <Summary invite={invite} />
        {matches ? (
          <form action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={`${buttonClass("primary")} w-full`}>
              <UserPlus aria-hidden="true" />
              Accept and open {invite.workspaceName}
            </button>
          </form>
        ) : (
          <>
            <p className="text-fg-2">This invite is for {invite.email}, but you're logged in as {session.user.email}.</p>
            <form action={logOut} className="mt-6">
              <input type="hidden" name="next" value={page} />
              <button type="submit" className={`${buttonClass("shade")} w-full`}>
                <ArrowLeftRight aria-hidden="true" />
                Log out and use {invite.email}
              </button>
            </form>
          </>
        )}
      </AuthShell>
    );
  }
  const [account] = await sql`select 1 from users where email = ${invite.email}`;
  return (
    <AuthShell title={`Join ${invite.workspaceName}`} icon={Users} error={param(query.error)}>
      <Summary invite={invite} />
      {account ? (
        <Link href={`/login?${new URLSearchParams({ next: page, email: invite.email }).toString()}`} className={`${buttonClass("primary")} w-full`}>
          <LogIn aria-hidden="true" />
          Log in as {invite.email} to accept
        </Link>
      ) : (
        <JoinForm invite={invite} token={token} />
      )}
    </AuthShell>
  );
}
