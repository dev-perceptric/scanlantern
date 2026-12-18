import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ticketAdf, ticketMarkdown, ticketTitle, type TicketContent } from "../src/lib/ticket-format";
import { SiteError, TrackerError, isRepo, jiraFor, normalizeSite, trackerFor, type Credentials, type TrackerKind } from "../src/lib/trackers";
import { PLANS } from "../src/lib/plans";
import { FakeTrackers } from "./fake-trackers";

const CONTENT: TicketContent = {
  title: "Telnet is open",
  severity: "high",
  host: "example.com",
  summary: "Telnet sends logins in plain text.",
  steps: ["Block port 23.", "Rescan."],
  cves: ["CVE-2020-1234"],
  evidence: "banner ```oops```",
  link: "https://scanlantern.com/app/findings/abc",
};

const LONG = 500;
const MAX_TITLE = 240;
const RETRY_SECONDS = 30;
const TWO_COMMENTS = 2;
const FOUND = 302;
const OK = 200;
const FORBIDDEN = 403;
const MS = 1000;
const RESET_SECONDS = 90;
const PASS_HOST = async (): Promise<void> => undefined;

const credsFor = (kind: TrackerKind): Credentials => ({
  kind,
  token: "test-token",
  site: kind === "jira" ? "https://acme.atlassian.net" : null,
  account: kind === "jira" ? "me@example.com" : null,
  project: { jira: "SEC", linear: "team-1", github: "acme/web" }[kind],
  issueType: kind === "jira" ? "10001" : null,
});

let fake = new FakeTrackers();
const realFetch = globalThis.fetch;
beforeEach(() => {
  fake = new FakeTrackers();
  globalThis.fetch = fake.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("ticket text has the facts, the fix and a link back", () => {
  const markdown = ticketMarkdown(CONTENT);
  assert.ok(markdown.includes("**Severity:** High"));
  assert.ok(markdown.includes("1. Block port 23."));
  assert.ok(markdown.includes("scanlantern.com/app/findings/abc"));
  assert.ok(!markdown.includes("```oops"), "evidence can't end the code block early");
  assert.equal(ticketMarkdown({ ...CONTENT, evidence: null }).includes("Evidence"), false);
  assert.equal(ticketTitle(CONTENT), "[High] Telnet is open on example.com");
  assert.equal(ticketTitle({ ...CONTENT, title: "x".repeat(LONG) }).length, MAX_TITLE);
  const adf = JSON.stringify(ticketAdf(CONTENT));
  assert.ok(adf.includes('"type":"doc","version":1'));
  assert.ok(adf.includes('"type":"orderedList"'));
  assert.ok(!adf.includes('"text":""'), "ADF can't hold empty text nodes");
});

test("Jira sites must be public https hosts", () => {
  assert.equal(normalizeSite("acme.atlassian.net"), "https://acme.atlassian.net");
  assert.equal(normalizeSite("https://Acme.atlassian.net/jira/your-work"), "https://acme.atlassian.net");
  ["http://acme.atlassian.net", "https://10.0.0.5", "https://acme.atlassian.net:8443", "https://user@acme.atlassian.net", "localhost", ""].forEach((bad) =>
    assert.throws(() => normalizeSite(bad), SiteError, bad),
  );
});

test("GitHub repos are owner/name", () => {
  assert.equal(isRepo("acme/web-app"), true);
  assert.equal(isRepo("acme/.."), false);
  assert.equal(isRepo("acme"), false);
  assert.equal(isRepo("acme/web/../x"), false);
});

test("only paid plans sync tickets", () => {
  assert.equal(PLANS.free.tickets, false);
  assert.equal(PLANS.starter.tickets, true);
});

(["jira", "linear", "github"] as const).forEach((kind) => {
  test(`${kind}: create, close, reopen, and spot a deleted ticket`, async () => {
    const tracker = trackerFor(credsFor(kind), { checkHost: PASS_HOST });
    const projects = await tracker.projects();
    assert.ok(projects.length >= 1);
    assert.ok(!projects.some((project) => project.id === "acme/old"), "archived repos are hidden");
    const made = await tracker.create(CONTENT);
    assert.ok(made.key && made.url.startsWith("https://"));
    assert.equal(await tracker.state(made.id), "open");
    assert.equal(await tracker.close(made.id, "Verified fixed."), true);
    assert.equal(await tracker.state(made.id), "closed");
    assert.equal(await tracker.reopen(made.id, "Seen again."), true);
    assert.equal(await tracker.state(made.id), "open");
    assert.equal(fake.issues.get(made.id)?.comments.length, TWO_COMMENTS);
    fake.issues.delete(made.id);
    assert.equal(await tracker.state(made.id), "deleted");
    await assert.rejects(tracker.comment(made.id, "hi"), (error: unknown) => error instanceof TrackerError && error.code === "gone");
  });

  test(`${kind}: a revoked token is an auth error, and 429 waits`, async () => {
    const tracker = trackerFor(credsFor(kind), { checkHost: PASS_HOST });
    fake.revoked = true;
    await assert.rejects(tracker.projects(), (error: unknown) => error instanceof TrackerError && error.code === "auth");
    fake.revoked = false;
    fake.rateLimited = true;
    await assert.rejects(tracker.projects(), (error: unknown) => error instanceof TrackerError && error.code === "rate" && error.retryAfterSeconds === RETRY_SECONDS);
  });
});

test("Jira: no way to Done leaves a comment, and required fields are found before saving", async () => {
  fake.jiraHasDone = false;
  const jira = jiraFor(credsFor("jira"), { checkHost: PASS_HOST });
  const made = await jira.create(CONTENT);
  assert.equal(await jira.close(made.id, "Verified fixed."), false);
  assert.equal(fake.issues.get(made.id)?.comments.length, 1);
  assert.deepEqual(await jira.issueTypes("SEC"), [{ id: "10001", name: "Bug" }]);
  assert.deepEqual(await jira.blockers("SEC", "10001"), []);
  fake.jiraRequired = ["Team"];
  assert.deepEqual(await jira.blockers("SEC", "10001"), ["Team"]);
});

test("Jira: a site that resolves to a private address is refused before any call", async () => {
  const jira = trackerFor(credsFor("jira"), { checkHost: async () => Promise.reject(new Error("points to a private address")) });
  await assert.rejects(jira.projects(), (error: unknown) => error instanceof TrackerError && error.code === "bad");
  assert.equal(fake.calls, 0);
});

test("odd replies: redirects and HTML pages are errors, not success", async () => {
  globalThis.fetch = async (): Promise<Response> => new Response(null, { status: FOUND, headers: { location: "https://evil.example" } });
  await assert.rejects(trackerFor(credsFor("github")).projects(), (error: unknown) => error instanceof TrackerError && error.code === "down");
  globalThis.fetch = async (): Promise<Response> => new Response("<html>proxy</html>", { status: OK });
  await assert.rejects(trackerFor(credsFor("github")).projects(), (error: unknown) => error instanceof TrackerError && error.code === "down");
  globalThis.fetch = async (): Promise<Response> => new Response(JSON.stringify({ message: "API rate limit exceeded" }), { status: FORBIDDEN, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / MS) + RESET_SECONDS) } });
  await assert.rejects(trackerFor(credsFor("github")).projects(), (error: unknown) => error instanceof TrackerError && error.code === "rate");
});
