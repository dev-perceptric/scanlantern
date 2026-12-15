import { test } from "node:test";
import assert from "node:assert/strict";
import { checkApiSetup } from "../src/lib/api";
import { zapPlan } from "../src/lib/zap";

const HOST = "shop.example.com";
const blank = { kind: "openapi", definitionUrl: "", fileText: "", baseUrl: "" };

test("an OpenAPI setup needs a definition and stays on the target's host", () => {
  const ok = checkApiSetup({ ...blank, definitionUrl: "https://shop.example.com/openapi.json", baseUrl: "https://shop.example.com/api/v1" }, HOST);
  assert.deepEqual(ok, { ok: true, setup: { kind: "openapi", definitionUrl: "https://shop.example.com/openapi.json", definitionFile: null, baseUrl: "https://shop.example.com/api/v1" } });
  assert.equal(checkApiSetup(blank, HOST).ok, false);
  const elsewhere = checkApiSetup({ ...blank, definitionUrl: "https://shop.example.com/o.json", baseUrl: "https://api.other.com/" }, HOST);
  assert.equal(elsewhere.ok, false);
  const sneaky = checkApiSetup({ ...blank, definitionUrl: "https://x.com/o.json", baseUrl: "https://shop.example.com.evil.net/" }, HOST);
  assert.equal(sneaky.ok, false);
  const creds = checkApiSetup({ ...blank, definitionUrl: "https://x.com/o.json", baseUrl: "https://user:pw@shop.example.com/" }, HOST);
  assert.equal(creds.ok, false);
  assert.equal(checkApiSetup({ ...blank, definitionUrl: "file:///etc/passwd" }, HOST).ok, false);
});

test("uploads must look like the right kind of file", () => {
  assert.equal(checkApiSetup({ ...blank, fileText: "hello" }, HOST).ok, false);
  const file = checkApiSetup({ ...blank, fileText: '{"openapi":"3.0.0"}' }, HOST);
  assert.ok(file.ok && file.setup.definitionFile === '{"openapi":"3.0.0"}' && file.setup.baseUrl === "https://shop.example.com/");
});

test("GraphQL can ask the endpoint itself, which defaults to /graphql", () => {
  const graph = checkApiSetup({ ...blank, kind: "graphql" }, HOST);
  assert.ok(graph.ok && graph.setup.baseUrl === "https://shop.example.com/graphql");
  assert.equal(checkApiSetup({ ...blank, kind: "soap" }, HOST).ok, false);
});

interface Plan {
  readonly jobs: readonly { readonly type: string; readonly parameters: Readonly<Record<string, unknown>> }[];
}

test("the API plan imports the definition, points every call at the target, then attacks", () => {
  const api = { kind: "openapi", definitionUrl: "https://x.com/o.json", definitionPath: null, baseUrl: "https://shop.example.com/api" } as const;
  const plan = JSON.parse(zapPlan(api.baseUrl, "/tmp/out", "UA", { mode: "api", api })) as Plan; // the plan is JSON we just built
  assert.deepEqual(plan.jobs.map((job) => job.type), ["passiveScan-config", "openapi", "passiveScan-wait", "activeScan", "report"]);
  assert.deepEqual(plan.jobs[1].parameters, { apiUrl: "https://x.com/o.json", targetUrl: "https://shop.example.com/api", context: "site" });
  const graph = { kind: "graphql", definitionUrl: null, definitionPath: "/tmp/s.graphql", baseUrl: "https://shop.example.com/graphql" } as const;
  const graphPlan = JSON.parse(zapPlan(graph.baseUrl, "/tmp/out", "UA", { mode: "api", api: graph })) as Plan; // same
  assert.deepEqual(graphPlan.jobs[1], { type: "graphql", parameters: { endpoint: "https://shop.example.com/graphql", schemaFile: "/tmp/s.graphql" } });
});
