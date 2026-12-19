import { test, after } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { sql } from "../src/lib/db";
import { abuseReports, adminScans, feedDate, overview, searchPattern, searchWorkspaces, targetForHost, workspaceUsage } from "../src/lib/admin";
import { syncSubscription } from "../src/lib/billing";
import { authenticate, createKey } from "../src/lib/public-api";
import { finish, stillRunning } from "../src/lib/results";
import { SUSPENDED_TEXT, queueScan, scanBlock } from "../src/lib/scans";

const HTTP_FORBIDDEN = 403;
const tag = `admin${Date.now()}`;
const PLAN_COUNT = 4;
const BASE36 = 36;
/** Drops the "0." from Math.random's base-36 text. */
const PREFIX = 2;
const unique = (): string => Math.random().toString(BASE36).slice(PREFIX);

/** A workspace with one owner and one verified target. */
async function fixture(): Promise<{ readonly workspaceId: string; readonly userId: string; readonly targetId: string; readonly email: string; readonly host: string }> {
  const email = `${tag}-${unique()}@example.com`;
  const host = `${tag}-${unique()}.example.com`;
  const [user] = await sql`insert into users (email, password_hash) values (${email}, 'x') returning id`;
  const [workspace] = await sql`insert into workspaces (name, plan) values (${`${tag} Co`}, 'pro') returning id`;
  await sql`insert into memberships (workspace_id, user_id, role) values (${workspace.id}, ${user.id}, 'owner')`;
  const [target] = await sql`
    insert into targets (workspace_id, host, verify_token, verified_at, consent_at)
    values (${workspace.id}, ${host}, 'tok', now(), now()) returning id`;
  return { workspaceId: String(workspace.id), userId: String(user.id), targetId: String(target.id), email, host };
}

after(async () => {
  await sql`delete from abuse_reports where host like ${`${tag}%`}`;
  await sql`delete from workspaces where name like ${`${tag}%`}`;
  await sql`delete from users where email like ${`${tag}%`}`;
  await sql.end();
});

test("search patterns match ilike wildcards literally", () => {
  assert.equal(searchPattern("acme"), "%acme%");
  assert.equal(searchPattern(" 50%_off "), "%50\\%\\_off%");
  assert.equal(searchPattern("a\\b"), "%a\\\\b%");
});

test("OpenVAS feed versions read as dates", () => {
  assert.equal(feedDate("202412180705")?.toISOString(), "2024-12-18T07:05:00.000Z");
  assert.equal(feedDate("2024-12-18"), null);
  assert.equal(feedDate(null), null);
});

test("search finds a workspace by a member's email, and filters suspended ones", async () => {
  const { workspaceId, email } = await fixture();
  const found = await searchWorkspaces(email.toUpperCase(), "all");
  assert.equal(found.length, 1);
  assert.equal(found[0].id, workspaceId);
  assert.equal(found[0].owner, email);
  assert.equal(found[0].targets, 1);
  assert.equal((await searchWorkspaces(email, "suspended")).length, 0);
  await sql`update workspaces set suspended_at = now(), suspended_reason = 'test' where id = ${workspaceId}`;
  assert.equal((await searchWorkspaces(email, "suspended")).length, 1);
  assert.equal((await searchWorkspaces("%", "all")).every((row) => row.name.includes("%")), true);
});

test("a suspended workspace can't scan, and its API keys get 403", async () => {
  const { workspaceId, userId, targetId } = await fixture();
  assert.equal(await scanBlock(workspaceId, [targetId]), undefined);
  const key = await createKey(workspaceId, "test", "write", userId);
  const request = (): Request => new Request("http://localhost/api/v1/targets", { headers: { authorization: `Bearer ${key}` } });
  assert.ok(!("status" in (await authenticate(request(), "read"))));
  await sql`update workspaces set suspended_at = now(), suspended_reason = 'Unpaid' where id = ${workspaceId}`;
  assert.equal(await scanBlock(workspaceId, [targetId]), SUSPENDED_TEXT);
  const refused = await authenticate(request(), "read");
  assert.ok("status" in refused);
  assert.equal(refused.status, HTTP_FORBIDDEN);
  assert.equal((await refused.json()).error.code, "workspace_suspended");
});

test("a paused target can't scan", async () => {
  const { workspaceId, targetId, host } = await fixture();
  await sql`update targets set paused_at = now() where id = ${targetId}`;
  assert.ok(String(await scanBlock(workspaceId, [targetId])).includes(host));
});

test("a scan staff stopped stays stopped when the worker finishes it", async () => {
  const { workspaceId, userId, targetId } = await fixture();
  const scanId = await queueScan(workspaceId, targetId, userId, "manual");
  await sql`update scans set status = 'running' where id = ${scanId}`;
  assert.equal(await stillRunning(scanId), true);
  await sql`update scans set status = 'canceled', error = 'Stopped by ScanLantern.' where id = ${scanId}`;
  assert.equal(await stillRunning(scanId), false);
  await finish(scanId, "done", null);
  const [row] = await sql`select status, error from scans where id = ${scanId}`;
  assert.equal(row.status, "canceled");
  assert.equal(row.error, "Stopped by ScanLantern.");
  const listed = await adminScans("all", workspaceId);
  assert.equal(listed[0].id, scanId);
  assert.equal((await adminScans("active", workspaceId)).length, 0);
});

test("Stripe can't change a plan set by hand", async () => {
  const { workspaceId } = await fixture();
  const customer = `cus_${tag}`;
  await sql`update workspaces set stripe_customer_id = ${customer}, plan = 'msp', plan_override = 'msp' where id = ${workspaceId}`;
  const subscription = {
    id: `sub_${tag}`, customer, status: "canceled", cancel_at_period_end: false, metadata: {},
    items: { data: [{ price: { lookup_key: "scanlantern_starter_monthly" }, current_period_end: null }] },
  } as unknown as Stripe.Subscription; // test stub with only the fields syncSubscription reads
  await syncSubscription(subscription);
  const [row] = await sql`select plan, billing_status from workspaces where id = ${workspaceId}`;
  assert.equal(row.plan, "msp");
  assert.equal(row.billing_status, "canceled");
});

test("abuse reports link to the target with that host", async () => {
  const { targetId, host, workspaceId } = await fixture();
  assert.equal(await targetForHost(host), targetId);
  assert.equal(await targetForHost(`nothing-${host}`), null);
  await sql`insert into abuse_reports (target_id, host, reporter) values (${targetId}, ${host}, 'isp')`;
  const open = await abuseReports("open");
  const mine = open.find((report) => report.host === host);
  assert.equal(mine?.workspaceId, workspaceId);
  assert.equal(mine?.targetPaused, false);
});

test("overview and usage count what's there", async () => {
  const { workspaceId } = await fixture();
  const stats = await overview();
  assert.ok(stats.workspaces >= 1);
  assert.equal(stats.plans.length, PLAN_COUNT);
  const usage = await workspaceUsage(workspaceId, "pro");
  assert.deepEqual(usage.map((item) => item.used), [1, 1, 0, 0]);
});
