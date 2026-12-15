import postgres from "postgres";

const POOL_SIZE = 10;
const IDLE_SECONDS = 30;

declare global {
  // Reused across hot reloads in development so we don't open a new pool on every edit.
  var __sql: postgres.Sql | undefined;
}

function makeSql(): postgres.Sql {
  // postgres.js only connects on the first query, so a missing URL fails then, not while `next build` loads modules
  const url = process.env.DATABASE_URL ?? "postgres://missing-database-url@localhost/missing";
  return postgres(url, { max: POOL_SIZE, idle_timeout: IDLE_SECONDS, transform: { undefined: null } });
}

export const sql: postgres.Sql = globalThis.__sql ?? (globalThis.__sql = makeSql());
