// Checks the phone API on a running server: npx tsx scripts/mobile-smoke.ts http://127.0.0.1:3100
// It makes its own person and workspace in DATABASE_URL and removes them after, so it only runs against a local database.
import { hashPassword } from "../src/lib/auth";
import { sql } from "../src/lib/db";

const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];
const base = process.argv[2] ?? "http://127.0.0.1:3100";
const tag = `smoke${Date.now()}`;
const email = `${tag}@example.com`;
const password = `${tag}-password`;

interface Reply {
  readonly status: number;
  // The checks below read whatever fields each route returns.
  readonly body: Record<string, any>;
}

async function call(path: string, options: { readonly method?: string; readonly token?: string; readonly workspaceId?: string; readonly body?: unknown } = {}): Promise<Reply> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.workspaceId) headers["x-sl-workspace"] = options.workspaceId;
  const response = await fetch(`${base}/api/mobile/v1${path}`, { method: options.method ?? "GET", headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  return { status: response.status, body: await response.json() };
}

function check(name: string, passed: boolean, reply?: unknown): void {
  console.log(`${passed ? "ok  " : "FAIL"} ${name}`);
  if (passed) return;
  console.log(JSON.stringify(reply));
  process.exitCode = 1;
}

async function run(): Promise<void> {
  const [user] = await sql`insert into users (email, password_hash) values (${email}, ${await hashPassword(password)}) returning id`;
  const [workspace] = await sql`insert into workspaces (name, plan) values (${tag}, 'pro') returning id`;
  await sql`insert into memberships (workspace_id, user_id, role) values (${workspace.id}, ${user.id}, 'owner')`;
  const [target] = await sql`insert into targets (workspace_id, host, verify_token, verified_at, consent_at) values (${workspace.id}, ${`${tag}.example.com`}, 't', now(), now()) returning id`;
  const [finding] = await sql`insert into findings (workspace_id, target_id, fingerprint, scanner, severity, scanner_severity, title) values (${workspace.id}, ${target.id}, 'f', 'ports', 'high', 'high', 'Open port') returning id`;

  const login = await call("/session", { method: "POST", body: { email, password } });
  check("log in", login.status === 200, login);
  const auth = { token: String(login.body.token), workspaceId: String(workspace.id) };
  const me = await call("/me", auth);
  check("me", me.body.workspaces?.[0]?.id === workspace.id, me);
  const home = await call("/home", auth);
  check("home", home.body.top_findings?.[0]?.id === finding.id, home);
  const list = await call("/findings?status=open", auth);
  check("findings list", list.body.data?.length === 1, list);
  const detail = await call(`/findings/${finding.id}`, auth);
  check("finding detail", detail.body.data?.can_rescan === true, detail);
  const accepted = await call(`/findings/${finding.id}/status`, { ...auth, method: "POST", body: { status: "accepted", note: "Smoke" } });
  check("accept a finding", accepted.body.data?.status === "accepted", accepted);
  const comment = await call(`/findings/${finding.id}/comments`, { ...auth, method: "POST", body: { note: "Hello" } });
  check("comment", comment.body.data?.history?.[0]?.note === "Hello", comment);
  const started = await call(`/targets/${target.id}/scans`, { ...auth, method: "POST" });
  check("start a scan", started.status === 202, started);
  const scan = await call(`/scans/${started.body.data?.id}`, auth);
  check("read the scan", scan.body.data?.status === "queued", scan);
  const page = await fetch(`${base}/app`, { redirect: "manual", headers: { cookie: `sl_session=${auth.token}` } });
  check("a phone token is no use as a web cookie", (page.headers.get("location") ?? "").endsWith("/login"), page.status);
  const logout = await call("/session", { ...auth, method: "DELETE" });
  check("log out", logout.status === 200, logout);
  const gone = await call("/me", auth);
  check("me after logout is refused", gone.status === 401, gone);
}

async function main(): Promise<void> {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://missing").hostname;
  if (!LOCAL_HOSTS.includes(host)) throw new Error(`The smoke check only runs against a local database, and DATABASE_URL points at ${host}.`);
  try {
    await run();
  } finally {
    await sql`delete from workspaces where name = ${tag}`;
    await sql`delete from rate_limits where key = ${`login:${email}`}`;
    await sql`delete from users where email = ${email}`;
    await sql.end();
  }
}

await main();
