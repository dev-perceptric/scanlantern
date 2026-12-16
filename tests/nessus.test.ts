import { test } from "node:test";
import assert from "node:assert/strict";
import { NessusError, hostPrefix, parseNessus } from "../src/lib/nessus";
import { groupHosts, matchHost, type ImportTarget } from "../src/lib/nessus-import";
import { PICKABLE_STEPS, stepsFor } from "../src/lib/scans";

const SAMPLE = `<?xml version="1.0" ?>
<NessusClientData_v2>
  <Report name="Weekly servers">
    <ReportHost name="203.0.113.10">
      <HostProperties>
        <tag name="host-ip">203.0.113.10</tag>
        <tag name="host-fqdn">WWW.Example.com</tag>
      </HostProperties>
      <ReportItem port="443" svc_name="www" protocol="tcp" severity="3" pluginID="12345" pluginName="Apache &lt; 2.4.60 Multiple Flaws" pluginFamily="Web Servers">
        <synopsis>The web server is out of date.</synopsis>
        <solution>Upgrade to Apache 2.4.60 or later.
Restart the service.</solution>
        <plugin_output>Installed version : 2.4.41</plugin_output>
        <cve>CVE-2024-38476</cve>
        <cve>CVE-2024-38477</cve>
        <see_also>https://httpd.apache.org/security/vulnerabilities_24.html
not a link</see_also>
      </ReportItem>
      <ReportItem port="0" svc_name="general" protocol="tcp" severity="0" pluginID="19506" pluginName="Nessus Scan Information" />
      <ReportItem port="22" svc_name="ssh" protocol="tcp" severity="4" pluginID="999" pluginName="OpenSSH regreSSHion">
        <description>Remote code execution in OpenSSH.</description>
        <solution>n/a</solution>
      </ReportItem>
    </ReportHost>
    <ReportHost name="10.0.0.7">
      <HostProperties><tag name="host-ip">10.0.0.7</tag></HostProperties>
      <ReportItem port="23" svc_name="telnet" protocol="tcp" severity="2" pluginID="42263" pluginName="Unencrypted Telnet Server" />
    </ReportHost>
    <ReportHost name="lost.example.org">
      <ReportItem port="80" protocol="tcp" severity="1" pluginID="7" pluginName="Old thing" />
    </ReportHost>
  </Report>
</NessusClientData_v2>`;

const report = parseNessus(SAMPLE);
const [server, inside, lost] = report.hosts;

test("reads hosts, names and addresses from a .nessus file", () => {
  assert.equal(report.name, "Weekly servers");
  assert.equal(report.hosts.length, Number("3"));
  assert.equal(server.key, "203.0.113.10");
  assert.deepEqual(server.names, ["203.0.113.10", "www.example.com"]);
  assert.equal(lost.ip, undefined);
  assert.equal(lost.key, "lost.example.org");
});

test("turns Nessus items into findings and leaves out information items", () => {
  assert.equal(server.findings.length, Number("2"));
  const [apache, ssh] = server.findings;
  assert.equal(apache.scanner, "nessus");
  assert.equal(apache.severity, "high");
  assert.equal(apache.title, "Apache < 2.4.60 Multiple Flaws");
  assert.equal(apache.fingerprint, "nessus:203.0.113.10:12345:443/tcp");
  assert.ok(apache.fingerprint.startsWith(hostPrefix(server.key)));
  assert.deepEqual(apache.fix.steps, ["Upgrade to Apache 2.4.60 or later.", "Restart the service."]);
  assert.ok(apache.evidence.endsWith("port 443/tcp (www)\nInstalled version : 2.4.41"));
  assert.deepEqual(apache.refs, [
    "https://www.tenable.com/plugins/nessus/12345",
    "https://nvd.nist.gov/vuln/detail/CVE-2024-38476",
    "https://nvd.nist.gov/vuln/detail/CVE-2024-38477",
    "https://httpd.apache.org/security/vulnerabilities_24.html",
  ]);
  assert.equal(ssh.severity, "critical");
  assert.equal(ssh.summary, "Remote code execution in OpenSSH.");
  assert.equal(ssh.fix.steps.length, 1);
  assert.equal(inside.findings[0].severity, "medium");
  assert.equal(lost.findings[0].severity, "low");
});

test("refuses files that aren't .nessus or that declare entities", () => {
  assert.throws(() => parseNessus("<html><body>hi</body></html>"), NessusError);
  assert.throws(() => parseNessus('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><NessusClientData_v2/>'), NessusError);
  assert.deepEqual(parseNessus("<NessusClientData_v2><Report name=\"empty\"/></NessusClientData_v2>").hosts, []);
});

const TARGETS: readonly ImportTarget[] = [
  { id: "root", host: "example.com", network: false, ips: ["203.0.113.10"] },
  { id: "www", host: "www.example.com", network: false, ips: ["203.0.113.10"] },
  { id: "office", host: "10.0.0.0/24", network: true, ips: [] },
];

test("matches hosts to targets by name, then private network, then address", () => {
  assert.equal(matchHost(server, TARGETS)?.id, "www");
  assert.equal(matchHost(inside, TARGETS)?.id, "office");
  assert.equal(matchHost({ ...server, names: ["203.0.113.10"] }, TARGETS)?.id, "root");
  assert.equal(matchHost(lost, TARGETS), undefined);
});

test("groups hosts by target and lists the rest as skipped", () => {
  const { groups, skipped } = groupHosts(report.hosts, TARGETS);
  assert.equal(groups.size, Number("2"));
  assert.deepEqual(skipped.map((host) => host.key), ["lost.example.org"]);
});

test("the Nessus import can't be picked as a scan", () => {
  assert.ok(!PICKABLE_STEPS.includes("nessus"));
  assert.deepEqual(stepsFor(["nessus"]), ["nessus"]);
});
