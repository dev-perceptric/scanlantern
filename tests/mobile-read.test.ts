import { after, test } from "node:test";
import assert from "node:assert/strict";
import { GET as findingDetail } from "../src/app/api/mobile/v1/findings/[id]/route";
import { GET as findings } from "../src/app/api/mobile/v1/findings/route";
import { GET as home } from "../src/app/api/mobile/v1/home/route";
import { GET as me } from "../src/app/api/mobile/v1/me/route";
import { GET as scanDetail } from "../src/app/api/mobile/v1/scans/[id]/route";
import { GET as scans } from "../src/app/api/mobile/v1/scans/route";
import { GET as targetDetail } from "../src/app/api/mobile/v1/targets/[id]/route";
import { GET as targets } from "../src/app/api/mobile/v1/targets/route";
import { sql } from "../src/lib/db";
import { mobileCaller, type MobileCaller } from "../src/lib/mobile-api";
import { canRescan } from "../src/lib/mobile-data";
import { startMobileSession } from "../src/lib/mobile-session";
import { PLANS } from "../src/lib/plans";
import { TEST_IP, addDoneScan, addFinding, addTarget, addWorkspace, cleanUp, fixture, mobileRequest, withId } from "./mobile-helpers";

after(cleanUp);

const tokenFor = (userId: string): Promise<string> => startMobileSession(userId, false, TEST_IP, "test");

/** What a caller check ended with: "ok", or the refusal's status and code. */
async function outcome(result: MobileCaller | Response): Promise<string> {
  return "workspace" in result ? "ok" : `${result.status} ${(await result.json()).error.code}`;
}

const attempt = async (token: string, workspaceId: string | undefined, need: "read" | "write" = "read"): Promise<string> =>
  outcome(await mobileCaller(mobileRequest("/home", { token, workspaceId }), need));

test("me lists the worst workspace first and unscanned ones last", async () => {
  const { userId, workspaceId: unscanned } = await fixture();
  const [clean, bad] = [await addWorkspace(userId, { name: "Clean" }), await addWorkspace(userId, { name: "Bad" })];
  const [cleanTarget, badTarget] = [await addTarget(clean), await addTarget(bad)];
  await addDoneScan(clean, cleanTarget.id);
  await addDoneScan(bad, badTarget.id);
  await addFinding(bad, badTarget.id, { severity: "critical" });
  const body = await (await me(mobileRequest("/me", { token: await tokenFor(userId) }))).json();
  assert.deepEqual(body.workspaces.map((item: { score: number | null }) => item.score), [75, 100, null]);
  assert.deepEqual(body.workspaces.map((item: { id: string }) => item.id), [bad, clean, unscanned]);
  assert.equal(body.workspaces[0].open_findings.critical, 1);
  assert.equal(body.workspaces[0].band, "Fair health");
  assert.equal(body.workspaces[2].band, null);
});

test("an MSP member sees client workspaces, and loses them when removed", async () => {
  const { userId, workspaceId } = await fixture({ plan: "msp" });
  const client = await addWorkspace(null, { parentId: workspaceId, plan: "msp" });
  const token = await tokenFor(userId);
  assert.equal(await attempt(token, client), "ok");
  await sql`delete from memberships where user_id = ${userId}`;
  assert.equal(await attempt(token, client), "404 not_found");
});

test("a stranger gets 404", async () => {
  const [stranger, other] = [await fixture(), await fixture()];
  assert.equal(await attempt(await tokenFor(stranger.userId), other.workspaceId), "404 not_found");
});

test("a malformed workspace id gets 404, and a missing one gets 400", async () => {
  const token = await tokenFor((await fixture()).userId);
  assert.equal(await attempt(token, "not-an-id"), "404 not_found");
  assert.equal(await attempt(token, undefined), "400 workspace_required");
});

test("a viewer can read but not write", async () => {
  const { userId, workspaceId } = await fixture({ role: "viewer" });
  const token = await tokenFor(userId);
  assert.equal(await attempt(token, workspaceId), "ok");
  assert.equal(await attempt(token, workspaceId, "write"), "403 view_only");
});

test("a suspended workspace can be read but not changed", async () => {
  const { userId, workspaceId } = await fixture();
  await sql`update workspaces set suspended_at = now(), suspended_reason = 'Unpaid' where id = ${workspaceId}`;
  const token = await tokenFor(userId);
  assert.equal(await attempt(token, workspaceId), "ok");
  assert.equal(await attempt(token, workspaceId, "write"), "403 workspace_suspended");
  const body = await (await me(mobileRequest("/me", { token }))).json();
  assert.equal(body.workspaces[0].can_edit, false);
  assert.equal(body.workspaces[0].suspended_reason, "Unpaid");
});

test("the free plan works", async () => {
  const { userId, workspaceId } = await fixture({ plan: "free" });
  assert.equal(await attempt(await tokenFor(userId), workspaceId, "write"), "ok");
});

test("staff get no special access", async () => {
  const [staff, other] = [await fixture(), await fixture()];
  await sql`update users set is_admin = true where id = ${staff.userId}`;
  assert.equal(await attempt(await tokenFor(staff.userId), other.workspaceId), "404 not_found");
});

/** Calls a route as the owner of a fixture's workspace. */
const as = async (owner: { readonly userId: string; readonly workspaceId: string }, path: string): Promise<Request> =>
  mobileRequest(path, { token: await tokenFor(owner.userId), workspaceId: owner.workspaceId });

test("home shows the five worst open findings", async () => {
  const owner = await fixture();
  await addDoneScan(owner.workspaceId, owner.targetId);
  for (const severity of ["info", "medium", "medium", "high", "medium", "critical", "medium"] as const) await addFinding(owner.workspaceId, owner.targetId, { severity });
  const body = await (await home(await as(owner, "/home"))).json();
  assert.deepEqual(body.top_findings.map((item: { severity: string }) => item.severity), ["critical", "high", "medium", "medium", "medium"]);
  assert.equal(body.workspace.id, owner.workspaceId);
  assert.equal(body.latest_scan.status, "done");
  assert.equal(body.target_count, 1);
});

test("home leaves info notes out even when little else is open", async () => {
  const owner = await fixture();
  await addFinding(owner.workspaceId, owner.targetId, { severity: "info" });
  assert.deepEqual((await (await home(await as(owner, "/home"))).json()).top_findings, []);
});

test("home has no score before the first finished scan", async () => {
  const owner = await fixture();
  const body = await (await home(await as(owner, "/home"))).json();
  assert.equal(body.workspace.score, null);
  assert.equal(body.change_30d, null);
});

test("home compares with last month only when there was a scan back then", async () => {
  const owner = await fixture();
  await addDoneScan(owner.workspaceId, owner.targetId);
  assert.equal((await (await home(await as(owner, "/home"))).json()).change_30d, null);
  await addDoneScan(owner.workspaceId, owner.targetId, 40);
  await addFinding(owner.workspaceId, owner.targetId, { severity: "high" });
  assert.equal((await (await home(await as(owner, "/home"))).json()).change_30d, -10);
});

test("home with no targets", async () => {
  const { userId } = await fixture();
  const workspaceId = await addWorkspace(userId, { name: "Empty" });
  const body = await (await home(await as({ userId, workspaceId }, "/home"))).json();
  assert.equal(body.target_count, 0);
  assert.equal(body.latest_scan, null);
  assert.deepEqual(body.top_findings, []);
});

test("findings page through without repeats", async () => {
  const owner = await fixture();
  for (let count = 0; count < 3; count += 1) await addFinding(owner.workspaceId, owner.targetId);
  const first = await (await findings(await as(owner, "/findings?limit=2"))).json();
  const second = await (await findings(await as(owner, `/findings?limit=2&offset=${first.next_offset}`))).json();
  assert.equal(first.next_offset, 2);
  assert.equal(second.next_offset, null);
  assert.equal(new Set([...first.data, ...second.data].map((item: { id: string }) => item.id)).size, 3);
});

test("a bad filter gets 400", async () => {
  const response = await findings(await as(await fixture(), "/findings?status=nope"));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "bad_status");
});

test("finding detail has history and can_rescan", async () => {
  const owner = await fixture();
  const id = await addFinding(owner.workspaceId, owner.targetId, { scanner: "nessus" });
  await sql`insert into finding_events (finding_id, user_id, kind, note) values (${id}, ${owner.userId}, 'comment', 'On it')`;
  const { data } = await (await findingDetail(await as(owner, `/findings/${id}`), withId(id))).json();
  assert.equal(data.can_rescan, false);
  assert.equal(data.history[0].note, "On it");
  assert.equal(data.history[0].who, owner.email);
  assert.deepEqual(data.fix.steps, ["Close it."]);
});

test("canRescan is false for attack, api and nessus scans", () => {
  assert.equal(canRescan("attack", PLANS.pro), false);
  assert.equal(canRescan("api", PLANS.pro), false);
  assert.equal(canRescan("nessus", PLANS.pro), false);
  assert.equal(canRescan("unknown", PLANS.pro), false);
  assert.equal(canRescan("openvas", PLANS.free), false);
  assert.equal(canRescan("openvas", PLANS.pro), true);
  assert.equal(canRescan("ports", PLANS.free), true);
  assert.equal(canRescan("agent", PLANS.pro), true);
});

test("ids from another workspace get 404, and lists stay apart", async () => {
  const [owner, other] = [await fixture(), await fixture()];
  const findingId = await addFinding(other.workspaceId, other.targetId);
  const scanId = await addDoneScan(other.workspaceId, other.targetId);
  const request = await as(owner, "/x");
  assert.equal((await findingDetail(request, withId(findingId))).status, 404);
  assert.equal((await targetDetail(request, withId(other.targetId))).status, 404);
  assert.equal((await scanDetail(request, withId(scanId))).status, 404);
  assert.equal((await scanDetail(request, withId("nope"))).status, 404);
  assert.deepEqual((await (await scans(await as(owner, `/scans?target_id=${other.targetId}`))).json()).data, []);
  assert.deepEqual((await (await targets(request)).json()).data.map((item: { id: string }) => item.id), [owner.targetId]);
});
