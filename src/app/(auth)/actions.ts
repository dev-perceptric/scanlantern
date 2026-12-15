"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@/lib/db";
import { audit, clientIp, completeTwoFactor, endSession, getSession, hashPassword, rateLimit, startSession, verifyPassword } from "@/lib/auth";
import { codeMatches } from "@/lib/totp";

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;
const MAX_TEXT = 120;
const LOGIN_TRIES = 10;
const SIGNUPS_PER_IP = 5;
const CODE_TRIES = 6;
const WINDOW_SECONDS = 900;
const HOUR_SECONDS = 3600;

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
    return String(user.id);
  });
  await audit(null, userId, "user.signup");
  await startSession(userId, false);
  redirect(afterLogin(parsed.data.domain));
}

export async function logIn(form: FormData): Promise<void> {
  const parsed = LogIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/login", "Enter your email and password.");
  const email = parsed.data.email.trim().toLowerCase();
  if (!(await rateLimit(`login:${email}`, LOGIN_TRIES, WINDOW_SECONDS))) back("/login", "Too many tries. Wait 15 minutes and try again.");
  const [user] = await sql`select id, password_hash, totp_enabled from users where email = ${email}`;
  const ok = user ? await verifyPassword(user.password_hash, parsed.data.password) : false;
  if (!user || !ok) back("/login", "That email and password don't match.");
  await startSession(user.id, user.totp_enabled);
  await audit(null, user.id, "user.login");
  redirect(user.totp_enabled ? "/login/2fa" : "/app");
}

export async function checkTwoFactor(form: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!(await rateLimit(`2fa:${session.user.id}`, CODE_TRIES, WINDOW_SECONDS))) back("/login/2fa", "Too many wrong codes. Wait 15 minutes.");
  const [row] = await sql`select totp_secret from users where id = ${session.user.id}`;
  if (!row?.totp_secret || !codeMatches(row.totp_secret, String(form.get("code") ?? ""))) back("/login/2fa", "That code didn't work. Check the time on your phone and try again.");
  await completeTwoFactor(session.user.id);
  redirect("/app");
}

export async function logOut(): Promise<void> {
  await endSession();
  redirect("/");
}
