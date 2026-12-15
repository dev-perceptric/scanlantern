import { test } from "node:test";
import assert from "node:assert/strict";
import { portEntry, udpEntry } from "../src/lib/fixes";
import { PLANS } from "../src/lib/plans";
import { UDP_PORTS, describeService, isOpenResolver, parseGrepable, probeBytes } from "../src/lib/ports";

const SSH = 22;
const HTTPS_ALT = 8443;
const ODD_REDIS = 6380;
const ODD_SSH = 2222;
const DNS = 53;
const SNMP = 161;
const SNMP_PROBE_BYTES = 40;
const SHORT_REPLY = 2;

const GREPABLE = [
  "# Nmap 7.94SVN scan initiated as: nmap -sT -sV -Pn -n -p 22,6380,8443,9 -oG - 203.0.113.5",
  "Host: 203.0.113.5 ()\tStatus: Up",
  "Host: 203.0.113.5 ()\tPorts: 22/open/tcp//ssh//OpenSSH 8.9p1 Ubuntu 3ubuntu0.10 (Ubuntu Linux; protocol 2.0)/, 6380/open/tcp//redis//Redis key-value store 7.0.12/, 8443/open/tcp//ssl|http//nginx 1.24.0/, 9/closed/tcp//discard///\tIgnored State: closed (1)",
  "# Nmap done -- 1 IP address (1 host up) scanned in 12.34 seconds",
].join("\n");

test("reads Nmap's grepable service list", () => {
  const services = parseGrepable(GREPABLE);
  assert.deepEqual([...services.keys()], [SSH, ODD_REDIS, HTTPS_ALT]);
  assert.deepEqual(services.get(SSH), { name: "ssh", tls: false, version: "OpenSSH 8.9p1 Ubuntu 3ubuntu0.10 (Ubuntu Linux; protocol 2.0)" });
  assert.deepEqual(services.get(HTTPS_ALT), { name: "http", tls: true, version: "nginx 1.24.0" });
  assert.equal(describeService(services.get(HTTPS_ALT)), "Service: http over TLS, nginx 1.24.0.");
  assert.equal(describeService(undefined), "");
  assert.equal(parseGrepable("garbage").size, 0);
});

test("risky services are flagged on unusual ports", () => {
  assert.equal(portEntry(ODD_REDIS, "redis").severity, "critical");
  assert.equal(portEntry(ODD_REDIS).severity, "info");
  assert.equal(portEntry(ODD_SSH, "ssh").title, `SSH is open to the internet (port ${ODD_SSH})`);
  assert.equal(portEntry(HTTPS_ALT, "http").title, `Port ${HTTPS_ALT} is open (HTTPS alternate)`);
});

test("UDP findings use UDP firewall steps", () => {
  const entry = udpEntry(SNMP);
  assert.equal(entry.severity, "high");
  assert.ok(entry.fix.by?.["Ubuntu (ufw)"]?.[0].endsWith(`${SNMP}/udp`));
  assert.equal(udpEntry(DNS).severity, "info");
  assert.equal(udpEntry(DNS, true).severity, "high");
});

test("every UDP port has a request to send", () => {
  assert.ok(UDP_PORTS.every((port) => probeBytes(port).length > 0));
  assert.equal(probeBytes(SNMP).length, SNMP_PROBE_BYTES);
});

test("spots an open DNS resolver", () => {
  const header = (flags: string, answers: string): Buffer => Buffer.from(`534c${flags}0001${answers}00000000`, "hex");
  assert.equal(isOpenResolver(header("8180", "0001")), true);
  assert.equal(isOpenResolver(header("8100", "0001")), false, "recursion not available");
  assert.equal(isOpenResolver(header("8185", "0000")), false, "refused");
  assert.equal(isOpenResolver(Buffer.alloc(SHORT_REPLY)), false);
});

test("free scans the top ports, paid plans scan every port", () => {
  assert.equal(PLANS.free.ports, "top");
  assert.equal(PLANS.starter.ports, "full");
  assert.equal(PLANS.msp.ports, "full");
});
