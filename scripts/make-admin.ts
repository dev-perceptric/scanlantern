// Gives one existing account access to /admin, or takes it away with --remove.
// Usage: tsx scripts/make-admin.ts someone@example.com [--remove]
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });

async function main(): Promise<void> {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const remove = process.argv.includes("--remove");
  if (!email.includes("@")) throw new Error("Pass the account's email: tsx scripts/make-admin.ts someone@example.com");
  const [user] = await sql`update users set is_admin = ${!remove} where email = ${email} returning id, totp_enabled`;
  if (!user) throw new Error(`No account with the email ${email}. Sign up first.`);
  await sql`insert into audit_log (user_id, action, detail) values (${user.id}, ${remove ? "admin.removed" : "admin.granted"}, ${sql.json({ email, by: "make-admin script" })})`;
  console.log(remove ? `${email} is no longer staff.` : `${email} is now staff.`);
  if (!remove && !user.totp_enabled) console.log("Turn on two-step login in Settings before opening /admin.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(() => void sql.end());
