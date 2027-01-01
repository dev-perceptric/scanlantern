// Makes the demo account for Apple's app reviewers: made-up workspaces, targets and findings, no two-step login, and no real customer data.
// Run it again to reset the sample data. The password comes from DEMO_PASSWORD, so it never lands in the repo or the shell's process list.
// Usage: DEMO_PASSWORD=… tsx scripts/demo-account.ts reviewer@example.com
import { hashPassword } from "../src/lib/auth";
import { sql } from "../src/lib/db";
import { EMAIL_ENTRIES, HEADER_ENTRIES, portEntry } from "../src/lib/fixes";
import type { Fix, Severity } from "../src/lib/findings";

const MIN_PASSWORD = 12;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const ACCOUNT_AGE_DAYS = 60;
/** Marks the workspaces this script owns, so a rerun can never delete a real one. */
const MARK = "demo-account script";

interface Sample {
  readonly entry: { readonly severity: Severity; readonly title: string; readonly summary: string; readonly fix: Fix; readonly refs?: readonly string[] };
  readonly scanner: string;
  readonly evidence: string;
  readonly daysAgo: number;
  readonly status?: "open" | "accepted" | "false_positive" | "fixed";
  readonly note?: string;
}

interface Site {
  readonly host: string;
  readonly samples: readonly Sample[];
}

// The .example ending is reserved for samples, so these names can never belong to anyone.
const COMPANIES: readonly { readonly name: string; readonly sites: readonly Site[] }[] = [
  {
    name: "Northwind (demo)",
    sites: [
      {
        host: "shop.northwind.example",
        samples: [
          { entry: portEntry(6379), scanner: "ports", evidence: "6379/tcp open redis Redis key-value store 6.0.16", daysAgo: 2 },
          { entry: portEntry(3389), scanner: "ports", evidence: "3389/tcp open ms-wbt-server Microsoft Terminal Services", daysAgo: 12 },
          { entry: Object.values(HEADER_ENTRIES)[0], scanner: "headers", evidence: "GET / HTTP/1.1 returned no Strict-Transport-Security header.", daysAgo: 20, status: "accepted", note: "Planned with the new site next month." },
          { entry: portEntry(21), scanner: "ports", evidence: "21/tcp open ftp vsftpd 3.0.5", daysAgo: 40, status: "fixed" },
        ],
      },
      { host: "northwind.example", samples: [{ entry: Object.values(EMAIL_ENTRIES)[0], scanner: "email", evidence: "No matching TXT record was found.", daysAgo: 9 }] },
    ],
  },
  { name: "Juniper Dental (demo)", sites: [{ host: "juniperdental.example", samples: [{ entry: Object.values(HEADER_ENTRIES)[1], scanner: "headers", evidence: "The header is missing from the home page.", daysAgo: 5 }] }] },
  { name: "Harbor Books (demo)", sites: [{ host: "harborbooks.example", samples: [] }] },
];

const daysBack = (days: number): Date => new Date(Date.now() - days * DAY_MS);

async function addSite(workspaceId: string, userId: string, site: Site): Promise<void> {
  const [target] = await sql`
    insert into targets (workspace_id, host, verify_token, verified_at, consent_at, created_at, paused_at)
    values (${workspaceId}, ${site.host}, ${MARK}, now(), now(), ${daysBack(ACCOUNT_AGE_DAYS)}, null) returning id`;
  const finished = new Date(Date.now() - HOUR_MS);
  const steps = ["email", "headers", "ports", "ssl", "nuclei"].map((scanner) => ({ scanner, status: "done", found: site.samples.filter((sample) => sample.scanner === scanner && sample.status !== "fixed").length }));
  await sql`
    insert into scans (workspace_id, target_id, trigger, status, steps, created_at, started_at, finished_at)
    values (${workspaceId}, ${target.id}, 'schedule', 'done', ${sql.json(steps)}, ${finished}, ${finished}, ${finished})`;
  await Promise.all(
    site.samples.map(async ({ entry, scanner, evidence, daysAgo, status = "open", note }, index) => {
      const fixedAt = status === "fixed" ? daysBack(1) : null;
      const [finding] = await sql`
        insert into findings (workspace_id, target_id, fingerprint, scanner, severity, scanner_severity, title, summary, fix, evidence, refs, status, first_seen_at, last_seen_at, fixed_at)
        values (${workspaceId}, ${target.id}, ${`demo-${index}`}, ${scanner}, ${entry.severity}, ${entry.severity}, ${entry.title}, ${entry.summary}, ${sql.json(JSON.parse(JSON.stringify(entry.fix)))},
                ${evidence}, ${sql.json([...(entry.refs ?? [])])}, ${status}, ${daysBack(daysAgo)}, ${fixedAt ?? finished}, ${fixedAt})
        returning id`;
      if (status === "fixed") await sql`insert into finding_events (finding_id, kind, from_status, to_status, created_at) values (${finding.id}, 'auto_fixed', 'open', 'fixed', ${fixedAt})`;
      if (note) await sql`insert into finding_events (finding_id, user_id, kind, from_status, to_status, note, created_at) values (${finding.id}, ${userId}, 'status', 'open', ${status}, ${note}, ${daysBack(daysAgo - 1)})`;
    }),
  );
}

async function main(): Promise<void> {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const password = process.env.DEMO_PASSWORD ?? "";
  if (!email.includes("@")) throw new Error("Pass the demo account's email: tsx scripts/demo-account.ts reviewer@example.com");
  if (password.length < MIN_PASSWORD) throw new Error(`Set DEMO_PASSWORD to at least ${MIN_PASSWORD} characters.`);

  const [existing] = await sql`select u.id, exists (select 1 from audit_log a where a.user_id = u.id and a.action = 'demo.created') as demo from users u where u.email = ${email}`;
  if (existing && !existing.demo) throw new Error(`${email} is a real account. Pick an email that nobody uses.`);

  const hash = await hashPassword(password);
  const [user] = existing
    ? await sql`update users set password_hash = ${hash} where id = ${existing.id} returning id`
    : await sql`insert into users (email, password_hash, name) values (${email}, ${hash}, 'App reviewer') returning id`;
  if (!existing) await sql`insert into audit_log (user_id, action, detail) values (${user.id}, 'demo.created', ${sql.json({ by: MARK })})`;
  await sql`delete from workspaces w where exists (select 1 from memberships m where m.workspace_id = w.id and m.user_id = ${user.id}) and exists (select 1 from targets t where t.workspace_id = w.id and t.verify_token = ${MARK})`;

  await Promise.all(
    COMPANIES.map(async ({ name, sites }) => {
      const [workspace] = await sql`insert into workspaces (name, plan, created_at) values (${name}, 'pro', ${daysBack(ACCOUNT_AGE_DAYS)}) returning id`;
      await sql`insert into memberships (workspace_id, user_id, role) values (${workspace.id}, ${user.id}, 'owner')`;
      await Promise.all(sites.map((site) => addSite(String(workspace.id), String(user.id), site)));
    }),
  );
  console.log(`The demo account ${email} is ready, with ${COMPANIES.length} workspaces.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(() => void sql.end());
