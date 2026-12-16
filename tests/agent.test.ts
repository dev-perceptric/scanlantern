import { test } from "node:test";
import assert from "node:assert/strict";
import { AgentReport, agentFindings, agentPorts, agentToken, ipInNetwork, isPrivateIp, parseNetwork, parseToken } from "../src/lib/agent";
import { PLANS } from "../src/lib/plans";
import { DEFAULT_STEPS, PICKABLE_STEPS, isPickable, stepAllowed, stepsFor } from "../src/lib/scans";

const ID = "4f1c2a9e-1b2c-4d5e-8f90-0a1b2c3d4e5f";

test("tokens round-trip and junk is refused", () => {
  assert.deepEqual(parseToken(`Bearer ${agentToken(ID, "s3cret")}`), { agentId: ID, secret: "s3cret" });
  assert.equal(parseToken("Bearer sla_short.x"), undefined);
  assert.equal(parseToken(`Bearer sla_${ID}`), undefined);
  assert.equal(parseToken(null), undefined);
});

test("parseNetwork keeps private ranges up to /22 and tidies them", () => {
  assert.deepEqual(parseNetwork(" 192.168.1.77/24 "), { ok: true, network: "192.168.1.0/24" });
  assert.deepEqual(parseNetwork("10.0.0.5"), { ok: true, network: "10.0.0.5/32" });
  assert.deepEqual(parseNetwork("172.31.4.0/22"), { ok: true, network: "172.31.4.0/22" });
  ["8.8.8.0/24", "172.32.0.0/24", "10.0.0.0/21", "10.0.0.256", "10.0.0.0/33", "fd00::1", "10.0.0.0/24/1", "1e1.0.0.1"].forEach((bad) => {
    assert.equal(parseNetwork(bad).ok, false, bad);
  });
});

test("address helpers", () => {
  assert.equal(isPrivateIp("100.100.1.1"), true);
  assert.equal(isPrivateIp("100.128.0.1"), false);
  assert.equal(ipInNetwork("10.0.0.255", "10.0.0.0/24"), true);
  assert.equal(ipInNetwork("10.0.1.0", "10.0.0.0/24"), false);
});

test("full plans check ports 1 to 1024 plus the common list", () => {
  const top = agentPorts("top");
  const full = agentPorts("full");
  assert.ok(top.includes(Number("6379")) && !top.includes(Number("7")));
  assert.ok(full.includes(Number("7")) && full.includes(Number("6379")));
  assert.equal(new Set(full).size, full.length);
});

const [SSH, TELNET, REDIS, TOO_BIG] = "22 23 6379 70000".split(" ").map(Number);

test("reports become risky-service findings plus one inventory", () => {
  const report = AgentReport.parse({
    hosts: [
      { ip: "192.168.1.5", name: "nas.local", ports: [{ port: SSH, banner: "SSH-2.0" }, { port: REDIS }] },
      { ip: "192.168.1.9", ports: [{ port: TELNET }] },
      { ip: "10.9.9.9", ports: [{ port: TELNET }] },
    ],
  });
  const findings = agentFindings("192.168.1.0/24", report.hosts);
  assert.deepEqual(
    findings.map((finding) => [finding.fingerprint, finding.severity]),
    [["agent:192.168.1.5:6379", "high"], ["agent:192.168.1.9:23", "high"], ["agent:inventory", "info"]],
  );
  const inventory = findings.at(-1);
  assert.equal(inventory?.title, "2 devices found on 192.168.1.0/24");
  assert.equal(inventory?.evidence, "192.168.1.5 (nas.local): 22 (SSH-2.0), 6379\n192.168.1.9: 23");
  assert.deepEqual(agentFindings("192.168.1.0/24", []), []);
});

test("report limits refuse bad ports", () => {
  assert.equal(AgentReport.safeParse({ hosts: [{ ip: "10.0.0.1", ports: [{ port: TOO_BIG }] }] }).success, false);
});

test("the agent scan never shows up in public scan pickers", () => {
  assert.equal(PICKABLE_STEPS.includes("agent"), false);
  assert.equal(DEFAULT_STEPS.includes("agent"), false);
  assert.equal(isPickable("agent"), false);
  assert.deepEqual(stepsFor(["agent", "headers"]), ["agent"]);
  assert.equal(stepAllowed("agent", PLANS.free), false);
  assert.equal(stepAllowed("agent", PLANS.starter), true);
});
