import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLogin, loginSecrets, parseHeaders, redact, type LoginInput } from "../src/lib/login";
import { zapPlan } from "../src/lib/zap";

const HOST = "app.example.com";
const blank: LoginInput = { method: "headers", headersText: "", loginUrl: "", userField: "", passField: "", username: "", password: "", loggedInText: "" };

test("headers are read as Name: value lines and checked", () => {
  assert.deepEqual(parseHeaders("Authorization: Bearer a:b\n\n Cookie: s=1 "), [
    { name: "Authorization", value: "Bearer a:b" },
    { name: "Cookie", value: "s=1" },
  ]);
  const ok = checkLogin({ ...blank, headersText: "Authorization: Bearer t0k3n" }, HOST, undefined);
  assert.ok(ok.ok && ok.login.headers[0].value === "Bearer t0k3n");
  assert.equal(checkLogin(blank, HOST, undefined).ok, false);
  assert.equal(checkLogin({ ...blank, headersText: "Host: evil.com" }, HOST, undefined).ok, false);
  assert.equal(checkLogin({ ...blank, headersText: "Bad Name: x" }, HOST, undefined).ok, false);
  assert.equal(checkLogin({ ...blank, headersText: "a: 1\nb: 2\nc: 3\nd: 4\ne: 5\nf: 6" }, HOST, undefined).ok, false);
});

test("blank secrets keep the saved ones", () => {
  const first = checkLogin({ ...blank, headersText: "X-Api-Key: secret-1" }, HOST, undefined);
  assert.ok(first.ok);
  const again = checkLogin(blank, HOST, first.login);
  assert.ok(again.ok && again.login.headers[0].value === "secret-1");
  const form = { ...blank, method: "form", loginUrl: "https://app.example.com/login", username: "scanner@example.com", password: "hunter2", loggedInText: "Log out" };
  const saved = checkLogin(form, HOST, undefined);
  assert.ok(saved.ok && saved.login.userField === "username");
  const kept = checkLogin({ ...form, password: "" }, HOST, saved.login);
  assert.ok(kept.ok && kept.login.password === "hunter2");
  assert.equal(checkLogin({ ...form, password: "" }, HOST, undefined).ok, false);
});

test("the login form must be on the target's host and say how to spot a login", () => {
  const form = { ...blank, method: "form", username: "u", password: "p", loggedInText: "Log out" };
  assert.equal(checkLogin({ ...form, loginUrl: "https://evil.com/login" }, HOST, undefined).ok, false);
  assert.equal(checkLogin({ ...form, loginUrl: "https://app.example.com/login", loggedInText: "" }, HOST, undefined).ok, false);
  assert.equal(checkLogin({ ...form, loginUrl: "https://app.example.com/login", userField: "a&b=c" }, HOST, undefined).ok, false);
});

test("secrets are scrubbed", () => {
  const checked = checkLogin({ ...blank, headersText: "Authorization: Bearer t0k3n" }, HOST, undefined);
  assert.ok(checked.ok);
  const secrets = loginSecrets(checked.login);
  assert.equal(redact("sent Bearer t0k3n twice: Bearer t0k3n", secrets), "sent [hidden] twice: [hidden]");
  assert.deepEqual(loginSecrets(undefined), []);
});

interface Plan {
  readonly env: { readonly contexts: readonly Readonly<Record<string, unknown>>[] };
  readonly jobs: readonly { readonly type: string; readonly parameters?: Readonly<Record<string, unknown>>; readonly rules?: readonly Readonly<Record<string, unknown>>[] }[];
}
const plan = (text: string): Plan => JSON.parse(text) as Plan; // the plan is JSON zapPlan just built

test("header logins add a replacer rule for the target host only", () => {
  const checked = checkLogin({ ...blank, headersText: "Cookie: s=1" }, HOST, undefined);
  assert.ok(checked.ok);
  const built = plan(zapPlan("https://app.example.com/", "/tmp/o", "UA", { login: checked.login }));
  assert.deepEqual(built.jobs.map((job) => job.type), ["passiveScan-config", "replacer", "spider", "passiveScan-wait", "report"]);
  const [rule] = built.jobs[1].rules ?? [];
  assert.equal(rule.matchType, "req_header");
  assert.equal(rule.replacementString, "s=1");
  assert.equal(rule.url, "^https?://app\\.example\\.com(:\\d+)?(/.*)?$");
  assert.equal(built.jobs[2].parameters?.postForm, false);
});

test("form logins set up ZAP authentication and keep the crawl from logging out", () => {
  const form = { ...blank, method: "form", loginUrl: "https://app.example.com/login", username: "u", password: "p", loggedInText: "Log out", userField: "email" };
  const checked = checkLogin(form, HOST, undefined);
  assert.ok(checked.ok);
  const built = plan(zapPlan("https://app.example.com/", "/tmp/o", "UA", { mode: "attack", login: checked.login }));
  const [context] = built.env.contexts;
  assert.deepEqual(context.users, [{ name: "scan-user", credentials: { username: "u", password: "p" } }]);
  assert.ok(Array.isArray(context.excludePaths));
  const auth = context.authentication as { readonly parameters: Readonly<Record<string, string>>; readonly verification: Readonly<Record<string, string>> }; // built by formLogin
  assert.equal(auth.parameters.loginRequestBody, "email={%username%}&password={%password%}");
  assert.equal(auth.verification.loggedInRegex, "\\QLog out\\E");
  const spider = built.jobs.find((job) => job.type === "spider");
  assert.equal(spider?.parameters?.user, "scan-user");
  assert.equal(spider?.parameters?.postForm, true);
});
