// Applies db/migrations/*.sql in order, once each. Runs on every start of the web container.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import postgres from "postgres";

const DIR = join(process.cwd(), "db", "migrations");
const CONNECT_TRIES = 30;
const CONNECT_WAIT_MS = 2000;
const MIGRATION_LOCK = 4242001; // any fixed number; stops two containers migrating at once

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });

async function waitForDb(triesLeft: number): Promise<void> {
  try {
    await sql`select 1`;
  } catch (error) {
    if (!triesLeft) throw error;
    await sleep(CONNECT_WAIT_MS);
    await waitForDb(triesLeft - 1);
  }
}

async function main(): Promise<void> {
  await waitForDb(CONNECT_TRIES);
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK})`;
    await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await tx`select name from schema_migrations`).map((row) => String(row.name)));
    const pending = readdirSync(DIR).filter((file) => file.endsWith(".sql") && !done.has(file)).sort();
    // Each file must finish before the next starts, so they run one after another.
    await pending.reduce(async (previous, file) => {
      await previous;
      console.log("migrate:", file);
      await tx.unsafe(readFileSync(join(DIR, file), "utf8"));
      await tx`insert into schema_migrations(name) values (${file})`;
    }, Promise.resolve());
  });
  await sql.end();
  console.log("migrate: up to date");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
