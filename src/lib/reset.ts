import { sql } from "./db";
import { randomToken, sha256 } from "./crypto";
import { appUrl, sendMessage } from "./email";

const RESET_MINUTES = 60;

/** Emails a one-hour password reset link. Older unused links stop working. */
export async function sendResetLink(userId: string, email: string): Promise<boolean> {
  const token = randomToken();
  await sql`update password_resets set used_at = now() where user_id = ${userId} and used_at is null`;
  await sql`insert into password_resets (id, user_id, expires_at) values (${sha256(token)}, ${userId}, now() + ${RESET_MINUTES} * interval '1 minute')`;
  return sendMessage({
    to: email,
    subject: "Reset your ScanLantern password",
    heading: "Reset your password",
    lines: ["Someone asked to reset the password for your ScanLantern account. If it was you, pick a new one with the button below. The link works once, for one hour."],
    action: { label: "Pick a new password", url: appUrl(`/reset?${new URLSearchParams({ token }).toString()}`) },
    footnote: "If you didn't ask for this, ignore this email. Your password stays the same.",
  });
}
