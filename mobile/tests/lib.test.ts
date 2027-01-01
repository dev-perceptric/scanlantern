import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, createApi } from "../src/lib/api";
import { changeText, commandIn, scanProgress, scanWhen, timeAgo, worstLine } from "../src/lib/format";
import { shouldLock } from "../src/lib/lock-rules";
import { routeForPush } from "../src/lib/push-route";
import type { ScanStep } from "../src/lib/types";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const ago = (ms: number): string => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const none = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };

test("timeAgo reads naturally at every distance", () => {
  assert.equal(timeAgo(ago(10_000), NOW), "Just now");
  assert.equal(timeAgo(ago(-5 * MINUTE), NOW), "Just now"); // the phone's clock can run behind the server's
  assert.equal(timeAgo(ago(MINUTE), NOW), "1 minute ago");
  assert.equal(timeAgo(ago(3 * HOUR), NOW), "3 hours ago");
  assert.equal(timeAgo(ago(2 * DAY), NOW), "2 days ago");
  assert.match(timeAgo(ago(60 * DAY), NOW), /2026/);
  assert.equal(timeAgo(null, NOW), "Never");
});

test("worstLine names the worst open problems", () => {
  assert.equal(worstLine({ score: 41, open_findings: { ...none, critical: 2, high: 5 } }), "2 critical");
  assert.equal(worstLine({ score: 96, open_findings: { ...none, low: 1 } }), "1 low");
  assert.equal(worstLine({ score: 100, open_findings: { ...none, info: 4 } }), "No open problems");
  assert.equal(worstLine({ score: null, open_findings: none }), "Not scanned yet");
});

test("changeText says which way the score moved", () => {
  assert.equal(changeText(-8), "Down 8 from last month");
  assert.equal(changeText(3), "Up 3 from last month");
  assert.equal(changeText(0), "Same as last month");
  assert.equal(changeText(null), null);
});

test("scanProgress counts finished steps", () => {
  const step = (status: ScanStep["status"]): ScanStep => ({ scanner: "ports", status, found: null, note: null });
  assert.equal(scanProgress({ status: "queued", steps: [] }), "Waiting to start");
  assert.equal(scanProgress({ status: "running", steps: [step("done"), step("skipped"), step("running"), step("pending")] }), "Running, 2 of 4 done");
  assert.equal(scanProgress({ status: "done", steps: [step("done")] }), "Finished");
  assert.equal(scanProgress({ status: "failed", steps: [] }), "Failed");
  assert.equal(scanProgress({ status: "canceled", steps: [] }), "Stopped");
});

test("a waiting scan was requested, not started", () => {
  assert.equal(scanWhen({ status: "queued", created_at: ago(0) }, NOW), "requested just now");
  assert.equal(scanWhen({ status: "done", created_at: ago(HOUR) }, NOW), "started 1 hour ago");
});

test("copying a step takes only the command", () => {
  assert.equal(commandIn("Or allow only your IP: sudo ufw allow from 1.2.3.4"), "sudo ufw allow from 1.2.3.4");
  assert.equal(commandIn("ssl_protocols TLSv1.2: on"), "ssl_protocols TLSv1.2: on");
});

test("the app locks after a minute in the background, and never when the lock is off", () => {
  assert.equal(shouldLock(true, NOW - MINUTE, NOW), true);
  assert.equal(shouldLock(true, NOW - MINUTE + 1, NOW), false);
  assert.equal(shouldLock(true, null, NOW), false);
  assert.equal(shouldLock(false, NOW - DAY, NOW), false);
  assert.equal(shouldLock(true, NOW + DAY, NOW), true); // the clock was set back while the app was away
});

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const FINDING = "22222222-2222-4222-8222-222222222222";

test("a push opens the finding, the list, or the workspaces", () => {
  assert.deepEqual(routeForPush({ workspace_id: WORKSPACE, finding_id: FINDING }), { workspaceId: WORKSPACE, path: `/finding/${FINDING}` });
  assert.deepEqual(routeForPush({ workspace_id: WORKSPACE, screen: "findings" }), { workspaceId: WORKSPACE, path: "/findings" });
  assert.deepEqual(routeForPush({ screen: "workspaces" }), { workspaceId: null, path: "/workspaces" });
});

test("a push with odd data just opens the app", () => {
  for (const data of [undefined, null, "x", {}, { workspace_id: WORKSPACE, finding_id: "../settings" }, { workspace_id: "nope", finding_id: FINDING }, { screen: "https://evil.example" }]) {
    assert.deepEqual(routeForPush(data), { workspaceId: null, path: "/" });
  }
});

interface Sent {
  readonly url: string;
  readonly init: RequestInit;
}

function fakeServer(reply: () => Promise<Response>): { readonly sent: Sent[]; readonly fetch: typeof fetch } {
  const sent: Sent[] = [];
  return {
    sent,
    fetch: async (url, init) => {
      sent.push({ url: String(url), init: init ?? {} });
      return reply();
    },
  };
}

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });

test("requests carry the token and workspace", async () => {
  const server = fakeServer(async () => json(200, { ok: true }));
  const api = createApi({ baseUrl: "https://example.com", fetch: server.fetch, token: () => "slm_x", workspaceId: () => WORKSPACE, onLoggedOut: () => {} });
  await api("/findings/1/status", { method: "POST", body: { status: "open" } });
  const headers = new Headers(server.sent[0].init.headers);
  assert.equal(server.sent[0].url, "https://example.com/api/mobile/v1/findings/1/status");
  assert.equal(headers.get("authorization"), "Bearer slm_x");
  assert.equal(headers.get("x-sl-workspace"), WORKSPACE);
  assert.equal(server.sent[0].init.body, '{"status":"open"}');
});

async function failure(reply: () => Promise<Response>, token: string | null = "slm_x"): Promise<{ readonly error: ApiError; readonly loggedOut: number }> {
  const calls = { loggedOut: 0 };
  const api = createApi({ baseUrl: "https://example.com", fetch: fakeServer(reply).fetch, token: () => token, workspaceId: () => null, onLoggedOut: () => { calls.loggedOut += 1; } });
  const error = await api("/me").then(() => assert.fail("should have failed"), (caught: unknown) => caught);
  assert.ok(error instanceof ApiError);
  return { error, loggedOut: calls.loggedOut };
}

test("the server's own message reaches the person", async () => {
  const { error, loggedOut } = await failure(async () => json(403, { error: { code: "view_only", message: "Your role can only view this workspace." } }));
  assert.deepEqual([error.code, error.message, error.offline, loggedOut], ["view_only", "Your role can only view this workspace.", false, 0]);
});

test("an ended login logs the app out, but a wrong password doesn't", async () => {
  assert.equal((await failure(async () => json(401, { error: { code: "unauthorized", message: "Please log in again." } }))).loggedOut, 1);
  assert.equal((await failure(async () => json(401, { error: { code: "mismatch", message: "No." } }), null)).loggedOut, 0);
});

test("no connection is marked offline, and a broken answer isn't shown raw", async () => {
  const offline = await failure(async () => { throw new TypeError("Network request failed"); });
  assert.equal(offline.error.offline, true);
  const broken = await failure(async () => new Response("<html>502</html>", { status: 502 }));
  assert.equal(broken.error.offline, false);
  assert.ok(!broken.error.message.includes("html"));
});
