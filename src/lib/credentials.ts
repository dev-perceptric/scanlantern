// Password and two-factor checks, shared by the web login and the phone app. The limits are shared too, so switching between them gives no extra guesses.
import { rateLimit, verifyPassword } from "./auth";
import { sql } from "./db";
import { codeMatches } from "./totp";

const LOGIN_TRIES = 10;
const CODE_TRIES = 6;
const WINDOW_SECONDS = 900;

export type PasswordCheck =
  | { readonly ok: true; readonly userId: string; readonly totpEnabled: boolean }
  | { readonly ok: false; readonly reason: "limited" | "mismatch" };

export async function checkPassword(rawEmail: string, password: string): Promise<PasswordCheck> {
  const email = rawEmail.trim().toLowerCase();
  if (!(await rateLimit(`login:${email}`, LOGIN_TRIES, WINDOW_SECONDS))) return { ok: false, reason: "limited" };
  const [user] = await sql`select id, password_hash, totp_enabled from users where email = ${email}`;
  const matches = user ? await verifyPassword(String(user.password_hash), password) : false;
  return user && matches ? { ok: true, userId: String(user.id), totpEnabled: Boolean(user.totp_enabled) } : { ok: false, reason: "mismatch" };
}

export async function checkCode(userId: string, code: string): Promise<"ok" | "limited" | "wrong"> {
  if (!(await rateLimit(`2fa:${userId}`, CODE_TRIES, WINDOW_SECONDS))) return "limited";
  const [row] = await sql`select totp_secret from users where id = ${userId}`;
  return row?.totp_secret && codeMatches(String(row.totp_secret), code) ? "ok" : "wrong";
}
