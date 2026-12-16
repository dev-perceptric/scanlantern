"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@/lib/db";
import { audit, clientIp, completeTwoFactor, endSession, getSession, hashPassword, pickWorkspace, rateLimit, requireUser, safeNext, startSession, verifyPassword } from "@/lib/auth";
import { randomToken, sha256 } from "@/lib/crypto";
import { appUrl, sendMessage } from "@/lib/email";
import { acceptInvite, findInvite } from "@/lib/teams";
import { codeMatches } from "@/lib/totp";

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;
const MAX_TEXT = 120;
const LOGIN_TRIES = 10;
const SIGNUPS_PER_IP = 5;
const CODE_TRIES = 6;
const WINDOW_SECONDS = 900;
const HOUR_SECONDS = 3600;
const RESETS_PER_HOUR = 5;
const RESET_MINUTES = 60;

const SignUp = z.object({
  email: z.email().max(MAX_TEXT),
  password: z.string().min(MIN_PASSWORD).max(MAX_PASSWORD),
  company: z.string().trim().min(1).max(MAX_TEXT),
  domain: z.string().max(MAX_TEXT).optional(),
});

const LogIn = z.object({ email: z.string().max(MAX_TEXT), password: z.string().max(MAX_PASSWORD) });

function back(path: string, error: string, extra: Record<string, string> = {}): never {
  redirect(`${path}?${new URLSearchParams({ error, ...extra }).toString()}`);
}

function afterLogin(domain: string | undefined): string {
  return domain ? `/app/targets/new?${new URLSearchParams({ host: domain }).toString()}` : "/app";
}

export async function signUp(form: FormData): Promise<void> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  const domain = String(form.get("domain") ?? "");
  if (!parsed.success) back("/signup", `Use a real email and a password of at least ${MIN_PASSWORD} characters.`, { domain });
  if (!(await rateLimit(`signup:${await clientIp()}`, SIGNUPS_PER_IP, HOUR_SECONDS))) back("/signup", "Too many sign-ups from your network. Try again in an hour.", { domain });
  const email = parsed.data.email.toLowerCase();
  const [exists] = await sql`select 1 from users where email = ${email}`;
  if (exists) back("/login", "You already have an account. Log in instead.");
  const passwordHash = await hashPassword(parsed.data.password);
  const userId = await sql.begin(async (tx) => {
    const [user] = await tx`insert into users (email, password_hash) values (${email}, ${passwordHash}) returning id`;
    const [workspace] = await tx`insert into workspaces (name, alert_email) values (${parsed.data.company}, ${email}) returning id`;
    await tx`insert into memberships (workspace_id, user_id, role) values (${workspace.id}, ${user.id}, 'owner')`;
    await tx`insert into alert_channels (workspace_id, kind, name, address, events, min_severity, created_by) values (${workspace.id}, 'email', 'Alert email', ${email}, ${["finding.new", "subdomain.new"]}, 'high', ${user.id})`;
    return String(user.id);
  });
  await audit(null, userId, "user.signup");
  await sendMessage({
    to: email,
    subject: "Welcome to ScanLantern",
    heading: "Welcome to ScanLantern",
    lines: [
      `Your workspace ${parsed.data.company} is ready. Here's how to get your first results:`,
      "- Add a domain or server you run.",
      "- Prove you own it with one DNS record or one small file.",
      "- Run a scan. Each problem comes with plain steps to fix it.",
    ],
    action: { label: "Add your first target", url: appUrl("/app/targets/new") },
    footnote: "You get this email because you made a ScanLantern account with this address.",
  });
  await startSession(userId, false);
  redirect(afterLogin(parsed.data.domain));
}

export async function logIn(form: FormData): Promise<void> {
  const next = safeNext(String(form.get("next") ?? ""));
  const keep: Record<string, string> = next === "/app" ? {} : { next };
  const parsed = LogIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/login", "Enter your email and password.", keep);
  const email = parsed.data.email.trim().toLowerCase();
  if (!(await rateLimit(`login:${email}`, LOGIN_TRIES, WINDOW_SECONDS))) back("/login", "Too many tries. Wait 15 minutes and try again.", keep);
  const [user] = await sql`select id, password_hash, totp_enabled from users where email = ${email}`;
  const ok = user ? await verifyPassword(user.password_hash, parsed.data.password) : false;
  if (!user || !ok) back("/login", "That email and password don't match.", keep);
  await startSession(user.id, user.totp_enabled);
  await audit(null, user.id, "user.login");
  redirect(user.totp_enabled ? `/login/2fa?${new URLSearchParams(keep).toString()}` : next);
}

export async function checkTwoFactor(form: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!(await rateLimit(`2fa:${session.user.id}`, CODE_TRIES, WINDOW_SECONDS))) back("/login/2fa", "Too many wrong codes. Wait 15 minutes.");
  const [row] = await sql`select totp_secret from users where id = ${session.user.id}`;
  if (!row?.totp_secret || !codeMatches(row.totp_secret, String(form.get("code") ?? ""))) back("/login/2fa", "That code didn't work. Check the time on your phone and try again.");
  await completeTwoFactor(session.user.id);
  redirect(safeNext(String(form.get("next") ?? "")));
}

const ResetRequest = z.object({ email: z.string().trim().max(MAX_TEXT) });
const ResetForm = z.object({ token: z.string().min(1).max(MAX_TEXT), password: z.string().min(MIN_PASSWORD).max(MAX_PASSWORD) });

/** Emails a one-hour reset link when the address has an account. The answer is the same either way, so nobody can test which emails have accounts. */
export async function requestReset(form: FormData): Promise<void> {
  const parsed = ResetRequest.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/forgot", "Enter your email.");
  const email = parsed.data.email.toLowerCase();
  const allowed = (await rateLimit(`reset:${await clientIp()}`, RESETS_PER_HOUR, HOUR_SECONDS)) && (await rateLimit(`reset:${email}`, RESETS_PER_HOUR, HOUR_SECONDS));
  if (!allowed) back("/forgot", "Too many reset emails. Wait an hour and try again.");
  const [user] = await sql`select id from users where email = ${email}`;
  if (user) {
    const token = randomToken();
    await sql`update password_resets set used_at = now() where user_id = ${user.id} and used_at is null`;
    await sql`insert into password_resets (id, user_id, expires_at) values (${sha256(token)}, ${user.id}, now() + ${RESET_MINUTES} * interval '1 minute')`;
    await sendMessage({
      to: email,
      subject: "Reset your ScanLantern password",
      heading: "Reset your password",
      lines: ["Someone asked to reset the password for your ScanLantern account. If it was you, pick a new one with the button below. The link works once, for one hour."],
      action: { label: "Pick a new password", url: appUrl(`/reset?${new URLSearchParams({ token }).toString()}`) },
      footnote: "If you didn't ask for this, ignore this email. Your password stays the same.",
    });
    await audit(null, String(user.id), "user.reset_requested");
  }
  redirect("/forgot?ok=sent");
}

/** Sets a new password from a reset link, then logs out every session so an old one can't stay in. */
export async function resetPassword(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const parsed = ResetForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/reset", `Use a password of at least ${MIN_PASSWORD} characters.`, { token });
  const passwordHash = await hashPassword(parsed.data.password);
  const userId = await sql.begin(async (tx) => {
    const [reset] = await tx`
      update password_resets set used_at = now()
      where id = ${sha256(parsed.data.token)} and used_at is null and expires_at > now()
      returning user_id`;
    if (!reset) return undefined;
    await tx`update users set password_hash = ${passwordHash} where id = ${reset.user_id}`;
    await tx`delete from sessions where user_id = ${reset.user_id}`;
    return String(reset.user_id);
  });
  if (!userId) back("/forgot", "That reset link has expired or was already used. Ask for a new one.");
  await audit(null, userId, "user.reset_password");
  redirect("/login?ok=reset");
}

export async function logOut(form?: FormData): Promise<void> {
  await endSession();
  const next = form?.get("next");
  redirect(next ? safeNext(String(next)) : "/");
}

// ---------- Invites ----------

const JoinForm = z.object({ token: z.string().min(1).max(MAX_TEXT), name: z.string().trim().max(MAX_TEXT), password: z.string().min(MIN_PASSWORD).max(MAX_PASSWORD) });

/** Makes an account from an invite. The invite proves the email, since only that inbox got the link. */
export async function joinByInvite(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const page = `/invite/${encodeURIComponent(token)}`;
  const parsed = JoinForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`${page}?${new URLSearchParams({ error: `Use a password of at least ${MIN_PASSWORD} characters.` }).toString()}`);
  if (!(await rateLimit(`signup:${await clientIp()}`, SIGNUPS_PER_IP, HOUR_SECONDS))) redirect(`${page}?${new URLSearchParams({ error: "Too many sign-ups from your network. Try again in an hour." }).toString()}`);
  const invite = await findInvite(parsed.data.token);
  if (!invite || invite.expired) redirect(page);
  const [exists] = await sql`select 1 from users where email = ${invite.email}`;
  if (exists) redirect(`/login?${new URLSearchParams({ next: page }).toString()}`);
  const passwordHash = await hashPassword(parsed.data.password);
  const [user] = await sql`insert into users (email, name, password_hash) values (${invite.email}, ${parsed.data.name}, ${passwordHash}) returning id`;
  const userId = String(user.id);
  await acceptInvite(invite, userId);
  await audit(invite.workspaceId, userId, "team.join", { email: invite.email, role: invite.role, newAccount: true });
  await startSession(userId, false, invite.workspaceId);
  redirect("/app");
}

/** Accepts an invite for the signed-in person, whose email must match it. */
export async function acceptInviteAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const user = await requireUser();
  const invite = await findInvite(token);
  if (!invite || invite.expired || invite.email !== user.email) redirect(`/invite/${encodeURIComponent(token)}`);
  await acceptInvite(invite, user.id);
  await audit(invite.workspaceId, user.id, "team.join", { email: invite.email, role: invite.role });
  await pickWorkspace(invite.workspaceId);
  redirect("/app");
}

/** For someone who isn't in any workspace any more: makes a new one they own. */
export async function createOwnWorkspace(form: FormData): Promise<void> {
  const user = await requireUser();
  const name = String(form.get("company") ?? "").trim().slice(0, MAX_TEXT);
  if (!name) back("/welcome", "Give your workspace a name.");
  const workspaceId = await sql.begin(async (tx) => {
    const [workspace] = await tx`insert into workspaces (name, alert_email) values (${name}, ${user.email}) returning id`;
    await tx`insert into memberships (workspace_id, user_id, role) values (${workspace.id}, ${user.id}, 'owner')`;
    await tx`insert into alert_channels (workspace_id, kind, name, address, events, min_severity, created_by) values (${workspace.id}, 'email', 'Alert email', ${user.email}, ${["finding.new", "subdomain.new"]}, 'high', ${user.id})`;
    return String(workspace.id);
  });
  await audit(workspaceId, user.id, "workspace.create");
  await pickWorkspace(workspaceId);
  redirect("/app");
}
