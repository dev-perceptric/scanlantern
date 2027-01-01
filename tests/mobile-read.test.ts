import { after, test } from "node:test";
import assert from "node:assert/strict";
import { GET as me } from "../src/app/api/mobile/v1/me/route";
import { sql } from "../src/lib/db";
import { mobileCaller, type MobileCaller } from "../src/lib/mobile-api";
import { startMobileSession } from "../src/lib/mobile-session";
import { TEST_IP, addDoneScan, addFinding, addTarget, addWorkspace, cleanUp, fixture, mobileRequest } from "./mobile-helpers";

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
