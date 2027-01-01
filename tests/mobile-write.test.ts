import { after, test } from "node:test";
import assert from "node:assert/strict";
import { POST as comment } from "../src/app/api/mobile/v1/findings/[id]/comments/route";
import { POST as setStatus } from "../src/app/api/mobile/v1/findings/[id]/status/route";
import { POST as scan } from "../src/app/api/mobile/v1/targets/[id]/scans/route";
import { sql } from "../src/lib/db";
import { MAX_NOTE } from "../src/lib/finding-ops";
import { startMobileSession } from "../src/lib/mobile-session";
import { PLANS } from "../src/lib/plans";
import { startScan } from "../src/lib/public-api-ops";
import { TEST_IP, addFinding, cleanUp, fixture, mobileRequest, withId, type Fixture } from "./mobile-helpers";

after(cleanUp);

type Route = (request: Request, context: ReturnType<typeof withId>) => Promise<Response>;

async function post(route: Route, owner: Fixture, id: string, body: unknown = {}): Promise<{ readonly status: number; readonly code: string | undefined; readonly data: Record<string, unknown> | undefined }> {
  const token = await startMobileSession(owner.userId, false, TEST_IP, "test");
  const response = await route(mobileRequest("/x", { method: "POST", token, workspaceId: owner.workspaceId, body }), withId(id));
  const json = await response.json();
  return { status: response.status, code: json.error?.code, data: json.data };
}

const statusOf = async (id: string): Promise<string> => String((await sql`select status from findings where id = ${id}`)[0].status);
const eventsOf = async (id: string): Promise<readonly Record<string, unknown>[]> => sql`select * from finding_events where finding_id = ${id} order by id`;

test("accepting a finding saves the status, note and history", async () => {
  const owner = await fixture();
  const id = await addFinding(owner.workspaceId, owner.targetId);
  const result = await post(setStatus, owner, id, { status: "accepted", note: " Known risk " });
  assert.equal(result.status, 200);
  assert.equal(result.data?.status, "accepted");
  assert.equal(await statusOf(id), "accepted");
  const [event] = await eventsOf(id);
  assert.deepEqual([event.user_id, event.kind, event.from_status, event.to_status, event.note], [owner.userId, "status", "open", "accepted", "Known risk"]);
});

test("nobody can mark a finding fixed", async () => {
  const owner = await fixture();
  const id = await addFinding(owner.workspaceId, owner.targetId);
  const result = await post(setStatus, owner, id, { status: "fixed" });
  assert.deepEqual([result.status, result.code], [400, "bad_status"]);
  assert.equal(await statusOf(id), "open");
});

test("a finding held by a risk rule can't be reopened", async () => {
  const owner = await fixture();
  const id = await addFinding(owner.workspaceId, owner.targetId, { status: "accepted", title: "Held" });
  const [rule] = await sql`insert into risk_rules (workspace_id, match_title, scope, action, reason) values (${owner.workspaceId}, 'Held', 'all', 'accept', 'test') returning id`;
  await sql`update findings set rule_id = ${rule.id} where id = ${id}`;
  const result = await post(setStatus, owner, id, { status: "open" });
  assert.deepEqual([result.status, result.code], [409, "held_by_rule"]);
  assert.equal(await statusOf(id), "accepted");
});

test("a finding in another workspace gets 404 and isn't changed", async () => {
  const [owner, other] = [await fixture(), await fixture()];
  const id = await addFinding(other.workspaceId, other.targetId);
  assert.equal((await post(setStatus, owner, id, { status: "accepted" })).status, 404);
  assert.equal((await post(comment, owner, id, { note: "hello" })).status, 404);
  assert.equal((await post(setStatus, owner, "nope", { status: "accepted" })).status, 404);
  assert.equal(await statusOf(id), "open");
  assert.equal((await eventsOf(id)).length, 0);
});

test("a comment is saved and cut to the limit, and an empty one is refused", async () => {
  const owner = await fixture();
  const id = await addFinding(owner.workspaceId, owner.targetId);
  assert.equal((await post(comment, owner, id, { note: "x".repeat(MAX_NOTE + 500) })).status, 200);
  assert.equal(String((await eventsOf(id))[0].note).length, MAX_NOTE);
  const empty = await post(comment, owner, id, { note: "   " });
  assert.deepEqual([empty.status, empty.code], [400, "empty_note"]);
});

test("a viewer can't change a status, comment or scan", async () => {
  const viewer = await fixture({ role: "viewer" });
  const id = await addFinding(viewer.workspaceId, viewer.targetId);
  const codes = [await post(setStatus, viewer, id, { status: "accepted" }), await post(comment, viewer, id, { note: "hi" }), await post(scan, viewer, viewer.targetId)].map((result) => result.code);
  assert.deepEqual(codes, ["view_only", "view_only", "view_only"]);
});

test("starting a scan is logged as coming from the app", async () => {
  const owner = await fixture();
  const result = await post(scan, owner, owner.targetId);
  assert.equal(result.status, 202);
  assert.equal(result.data?.status, "queued");
  const [row] = await sql`select ip, detail, user_id from audit_log where workspace_id = ${owner.workspaceId} and action = 'scan.start'`;
  assert.deepEqual([row.ip, row.detail.trigger, "key" in row.detail, row.user_id], [TEST_IP, "app", false, owner.userId]);
});

test("tapping scan twice returns the same scan", async () => {
  const owner = await fixture();
  const [first, second] = [await post(scan, owner, owner.targetId), await post(scan, owner, owner.targetId)];
  assert.deepEqual([first.status, second.status], [202, 200]);
  assert.equal(first.data?.id, second.data?.id);
  assert.equal((await sql`select 1 from scans where target_id = ${owner.targetId}`).length, 1);
});

test("a target that isn't verified, or isn't ours, can't be scanned", async () => {
  const [owner, other] = [await fixture(), await fixture()];
  await sql`update targets set verified_at = null where id = ${owner.targetId}`;
  const result = await post(scan, owner, owner.targetId);
  assert.deepEqual([result.status, result.code], [409, "not_verified"]);
  assert.equal((await post(scan, owner, other.targetId)).status, 404);
});

test("a body can't pick an attack scan", async () => {
  const owner = await fixture();
  assert.equal((await post(scan, owner, owner.targetId, { checks: ["attack"] })).status, 202);
  assert.equal((await sql`select checks from scans where target_id = ${owner.targetId}`)[0].checks, null);
});

test("an API key scan is still logged as api", async () => {
  const owner = await fixture();
  const started = await startScan({ workspaceId: owner.workspaceId, userId: owner.userId, plan: PLANS.pro, keyId: "key-1", ip: TEST_IP }, owner.targetId, {});
  assert.ok(started.ok);
  const [row] = await sql`select detail from audit_log where workspace_id = ${owner.workspaceId} and action = 'scan.start'`;
  assert.deepEqual([row.detail.trigger, row.detail.key], ["api", "key-1"]);
});
