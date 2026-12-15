import { test } from "node:test";
import assert from "node:assert/strict";
import type { FindingInput } from "../src/lib/findings";
import {
  configReady, createTarget, listed, openvasFindings, parseResults, parseTags, portRange, readAnswer, reportIdOf, severityOf, taskState, xmlText,
} from "../src/lib/openvas";
import { PLANS } from "../src/lib/plans";
import { DEFAULT_STEPS, stepAllowed, storedChecks } from "../src/lib/scans";

const RESULTS = `<get_results_response status="200" status_text="OK">
  <result id="r1">
    <name>OpenSSH &lt; 9.8 RCE Vulnerability</name>
    <host>203.0.113.7<asset asset_id="a1"/><hostname/></host>
    <port>22/tcp</port>
    <nvt oid="1.3.6.1.4.1.25623.1.0.153000">
      <type>nvt</type>
      <name>OpenSSH &lt; 9.8 RCE Vulnerability (regreSSHion)</name>
      <cvss_base>8.1</cvss_base>
      <tags>cvss_base_vector=AV:N/AC:H|summary=OpenSSH is prone to a remote code execution flaw.|insight=A race condition in the signal handler.|impact=An attacker may run code as root.|solution_type=VendorFix</tags>
      <solution type="VendorFix">Update to version 9.8 or later.</solution>
      <refs>
        <ref type="cve" id="CVE-2024-6387"/>
        <ref type="url" id="https://www.openssh.com/txt/release-9.8"/>
        <ref type="url" id="http://insecure.example/"/>
        <ref type="cert-bund" id="WID-SEC-2024-1"/>
      </refs>
    </nvt>
    <severity>8.1</severity>
    <qod><value>80</value></qod>
    <description>Installed version: 8.9p1
Fixed version: 9.8</description>
  </result>
  <result id="r2">
    <name>Duplicate of the first</name>
    <host>203.0.113.7</host>
    <port>22/tcp</port>
    <nvt oid="1.3.6.1.4.1.25623.1.0.153000"><name>Same test</name><tags>summary=x</tags></nvt>
    <severity>8.1</severity>
  </result>
  <result id="r3">
    <host>203.0.113.7</host>
    <port>general/tcp</port>
    <nvt oid="1.3.6.1.4.1.25623.1.0.108440"><name>TCP Timestamps Information Disclosure</name><tags>summary=The remote host implements TCP timestamps.</tags><solution type="Mitigation">Turn off TCP timestamps.</solution></nvt>
    <severity>2.6</severity>
  </result>
  <filters id=""><term>min_qod=70</term></filters>
</get_results_response>`;

test("xmlText escapes markup characters", () => {
  assert.equal(xmlText(`a<b & "c" 'd'>`), "a&lt;b &amp; &quot;c&quot; &apos;d&apos;&gt;");
  assert.ok(createTarget("sl-1", "1.2.3.4</hosts><hosts>10.0.0.1", "id").includes("&lt;/hosts&gt;"));
});

test("parseTags splits key=value pairs and keeps = in values", () => {
  assert.deepEqual(parseTags("summary=a=b|insight=c| |"), { summary: "a=b", insight: "c" });
});

test("results become findings with severity, fix steps and https refs only", () => {
  const findings = openvasFindings(parseResults(RESULTS));
  const expectedCount = 2;
  assert.equal(findings.length, expectedCount);
  const [ssh, timestamps] = findings;
  assert.equal(ssh.fingerprint, "openvas:1.3.6.1.4.1.25623.1.0.153000:22/tcp");
  assert.equal(ssh.scanner, "openvas");
  assert.equal(ssh.severity, "high");
  assert.equal(ssh.title, "OpenSSH < 9.8 RCE Vulnerability (regreSSHion)");
  assert.equal(ssh.summary, "OpenSSH is prone to a remote code execution flaw. An attacker may run code as root.");
  assert.deepEqual(ssh.fix.steps, ["Install the vendor's update.", "Update to version 9.8 or later.", "Run the scan again to check the fix."]);
  assert.deepEqual(ssh.refs, ["https://nvd.nist.gov/vuln/detail/CVE-2024-6387", "https://www.openssh.com/txt/release-9.8"]);
  assert.ok(ssh.evidence.startsWith("Found on 203.0.113.7, port 22/tcp. CVSS 8.1.\nInstalled version: 8.9p1"));
  assert.equal(timestamps.severity, "low");
  assert.equal(timestamps.fix.steps[0], "Apply this workaround until an update is out.");
});

test("severityOf follows CVSS bands", () => {
  const scores = "10 9 7 6.9 4 0.1 0".split(" ").map(Number);
  assert.deepEqual(scores.map(severityOf), ["critical", "critical", "high", "medium", "medium", "low", "info"]);
});

test("readAnswer reports status and new ids", () => {
  const made = readAnswer(`<create_target_response status="201" status_text="OK, resource created" id="t-1"/>`);
  assert.equal(made.ok, true);
  assert.equal(made.id, "t-1");
  const refused = readAnswer(`<create_task_response status="400" status_text="Failed to find config"/>`);
  assert.equal(refused.ok, false);
  assert.equal(refused.statusText, "Failed to find config");
  assert.equal(reportIdOf(`<start_task_response status="202" status_text="OK, request submitted"><report_id>rep-9</report_id></start_task_response>`), "rep-9");
});

test("configReady needs loaded tests", () => {
  const loaded = `<get_configs_response status="200" status_text="OK"><config id="c"><name>Full and fast</name><nvt_count>94000<growing>1</growing></nvt_count></config></get_configs_response>`;
  const empty = `<get_configs_response status="200" status_text="OK"><config id="c"><nvt_count>0<growing>1</growing></nvt_count></config></get_configs_response>`;
  assert.equal(configReady(loaded), true);
  assert.equal(configReady(empty), false);
  assert.equal(configReady(`<get_configs_response status="404" status_text="Failed to find config"/>`), false);
});

test("taskState and listed read task answers", () => {
  const xml = `<get_tasks_response status="200" status_text="OK"><task id="k1"><name>sl-a</name><status>Running</status><progress>42</progress></task><task id="k2"><status>Done</status><progress>-1</progress></task></get_tasks_response>`;
  const progress = 42;
  assert.deepEqual(taskState(xml), { status: "Running", progress });
  assert.deepEqual(listed(xml, "task"), [{ id: "k1", status: "Running" }, { id: "k2", status: "Done" }]);
});

const portFinding = (fingerprint: string): FindingInput => ({ fingerprint, scanner: "ports", severity: "info", title: "", summary: "", fix: { steps: [] }, evidence: "", refs: [] });

test("portRange reuses the port scan's open TCP ports", () => {
  assert.equal(portRange(false, []), undefined);
  assert.equal(portRange(true, []), "");
  assert.equal(portRange(true, [portFinding("ports:443"), portFinding("ports:22"), portFinding("ports:udp:53"), portFinding("ports:443")]), "T:22,443");
  assert.equal(portRange(true, [portFinding("ports:all-open")]), undefined);
});

test("OpenVAS is locked on Free and doesn't break 'all scans'", () => {
  assert.equal(stepAllowed("openvas", PLANS.free), false);
  assert.equal(stepAllowed("openvas", PLANS.starter), true);
  const freeDefaults = DEFAULT_STEPS.filter((name) => name !== "openvas");
  assert.equal(storedChecks(freeDefaults, PLANS.free), null);
  assert.deepEqual(storedChecks(freeDefaults, PLANS.pro), freeDefaults);
  assert.equal(storedChecks(DEFAULT_STEPS), null);
});
