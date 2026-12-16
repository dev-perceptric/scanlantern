// OpenVAS (Greenbone) support: the GMP commands the worker sends to gvmd, and how their XML answers become findings.
import { XMLParser } from "fast-xml-parser";
import type { FindingInput, Severity } from "./findings";

/** Built-in Greenbone objects. These ids are the same on every install. */
export const GVM_IDS = {
  fullAndFast: "daba56c8-73ec-11df-a475-002264764cea",
  openvasScanner: "08b69003-5fc2-4037-a479-93b440211c73",
  allIanaTcp: "33d0cd82-57c6-11e1-8ed1-406186ea4fc5",
} as const;

/** Every object the worker makes in gvmd starts with this, so leftovers can be found and removed. */
export const GVM_PREFIX = "sl-";

/** Results below this quality of detection are often wrong. 70 is Greenbone's own default. */
const MIN_QOD = 70;
const MAX_CHECKS = 4;
const MAX_HOSTS = 1;
const MAX_TEXT = 1200;
const MAX_EVIDENCE = 2000;
const MAX_REFS = 10;
const OK_STATUS_MIN = 200;
const OK_STATUS_MAX = 299;
const CRITICAL_SCORE = 9;
const HIGH_SCORE = 7;
const MEDIUM_SCORE = 4;

// ---------- Commands ----------

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

/**
 * Makes text safe inside XML.
 * Matches each of & < > " ' in "a<b & 'c'"; leaves "abc" alone. https://regex101.com/
 */
export const xmlText = (value: string): string => value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

export const authenticate = (username: string, password: string): string =>
  `<authenticate><credentials><username>${xmlText(username)}</username><password>${xmlText(password)}</password></credentials></authenticate>`;

export const getConfig = (): string => `<get_configs config_id="${GVM_IDS.fullAndFast}" details="0"/>`;

export const createPortList = (name: string, range: string): string =>
  `<create_port_list><name>${xmlText(name)}</name><port_range>${xmlText(range)}</port_range></create_port_list>`;

export const createTarget = (name: string, ip: string, portListId: string): string =>
  `<create_target><name>${xmlText(name)}</name><hosts>${xmlText(ip)}</hosts><port_list id="${xmlText(portListId)}"/><alive_tests>Consider Alive</alive_tests></create_target>`;

const preference = (name: string, value: number): string => `<preference><scanner_name>${name}</scanner_name><value>${value}</value></preference>`;

export const createTask = (name: string, targetId: string): string =>
  [
    `<create_task><name>${xmlText(name)}</name>`,
    `<config id="${GVM_IDS.fullAndFast}"/><target id="${xmlText(targetId)}"/><scanner id="${GVM_IDS.openvasScanner}"/>`,
    `<preferences>${preference("max_checks", MAX_CHECKS)}${preference("max_hosts", MAX_HOSTS)}</preferences>`,
    "</create_task>",
  ].join("");

export const startTask = (taskId: string): string => `<start_task task_id="${xmlText(taskId)}"/>`;
export const stopTask = (taskId: string): string => `<stop_task task_id="${xmlText(taskId)}"/>`;
export const getTask = (taskId: string): string => `<get_tasks task_id="${xmlText(taskId)}"/>`;
export const getOurTasks = (): string => `<get_tasks filter="name~${GVM_PREFIX} rows=-1"/>`;
export const getOurTargets = (): string => `<get_targets filter="name~${GVM_PREFIX} rows=-1"/>`;
export const getOurPortLists = (): string => `<get_port_lists filter="name~${GVM_PREFIX} rows=-1"/>`;

export const getResults = (reportId: string): string =>
  `<get_results details="1" notes="0" overrides="0" filter="report_id=${xmlText(reportId)} min_qod=${MIN_QOD} apply_overrides=0 severity&gt;0 rows=-1 sort-reverse=severity"/>`;

export const deleteTask = (taskId: string): string => `<delete_task task_id="${xmlText(taskId)}" ultimate="1"/>`;
export const deleteTarget = (targetId: string): string => `<delete_target target_id="${xmlText(targetId)}" ultimate="1"/>`;
export const deletePortList = (portListId: string): string => `<delete_port_list port_list_id="${xmlText(portListId)}" ultimate="1"/>`;

/**
 * The ports for OpenVAS to test. Undefined means Greenbone's list of all IANA-assigned TCP ports.
 * An empty string means the port scan finished and found no open TCP ports, so there's nothing to test.
 */
export function portRange(portScanDone: boolean, earlier: readonly FindingInput[]): string | undefined {
  if (!portScanDone) return undefined;
  const fingerprints = earlier.filter((finding) => finding.scanner === "ports").map((finding) => finding.fingerprint);
  if (fingerprints.includes("ports:all-open")) return undefined;
  const ports = fingerprints.map((fingerprint) => Number(fingerprint.slice("ports:".length))).filter((port) => Number.isInteger(port) && port > 0);
  return ports.length ? `T:${[...new Set(ports)].sort((a, b) => a - b).join(",")}` : "";
}

// ---------- Reading answers ----------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ["result", "ref", "task", "target", "port_list", "config"].includes(name),
});

type Node = Readonly<Record<string, unknown>>;

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);

const child = (node: unknown, key: string): unknown => (isNode(node) ? node[key] : undefined);

const nodes = (value: unknown): readonly Node[] => (Array.isArray(value) ? value.filter(isNode) : []);

/** The text of an element, whether it came back as a plain string or as an object with attributes. */
function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  const inner = child(value, "#text");
  return typeof inner === "string" || typeof inner === "number" ? String(inner) : "";
}

const attr = (node: unknown, name: string): string => text(child(node, `@${name}`));

/** The single top-level element of a GMP answer. */
function root(xml: string): { readonly name: string; readonly node: unknown } {
  const parsed: unknown = parser.parse(xml);
  const name = isNode(parsed) ? Object.keys(parsed).find((key) => !key.startsWith("?")) ?? "" : "";
  return { name, node: child(parsed, name) };
}

export interface GmpAnswer {
  readonly ok: boolean;
  readonly status: string;
  readonly statusText: string;
  readonly id: string;
  readonly node: unknown;
}

/** Reads a GMP answer: whether it worked, its message, and the id of anything it created. */
export function readAnswer(xml: string): GmpAnswer {
  const { node } = root(xml);
  const status = attr(node, "status");
  const code = Number(status);
  return { ok: code >= OK_STATUS_MIN && code <= OK_STATUS_MAX, status, statusText: attr(node, "status_text"), id: attr(node, "id"), node };
}

/** True when the Full and fast scan config has its tests loaded. They load from the feed after gvmd's first start. */
export function configReady(xml: string): boolean {
  const answer = readAnswer(xml);
  const config = nodes(child(answer.node, "config"))[0];
  return answer.ok && Number(text(child(config, "nvt_count"))) > 0;
}

export const reportIdOf = (xml: string): string => text(child(readAnswer(xml).node, "report_id"));

export interface TaskState {
  readonly status: string;
  readonly progress: number;
}

export function taskState(xml: string): TaskState {
  const task = nodes(child(readAnswer(xml).node, "task"))[0];
  return { status: text(child(task, "status")), progress: Number(text(child(task, "progress"))) || 0 };
}

/** Statuses after which a task won't change on its own. */
export const FINAL_STATUSES: ReadonlySet<string> = new Set(["Done", "Stopped", "Interrupted"]);
export const ACTIVE_STATUSES: ReadonlySet<string> = new Set(["Requested", "Queued", "Running", "Stop Requested", "Delete Requested"]);

export interface Listed {
  readonly id: string;
  readonly status: string;
}

/** Ids (and task statuses) from a get_tasks, get_targets or get_port_lists answer. */
export function listed(xml: string, element: "task" | "target" | "port_list"): readonly Listed[] {
  return nodes(child(readAnswer(xml).node, element)).map((node) => ({ id: attr(node, "id"), status: text(child(node, "status")) }));
}

// ---------- Results to findings ----------

export interface OpenvasResult {
  readonly oid: string;
  readonly name: string;
  readonly host: string;
  readonly port: string;
  readonly score: number;
  readonly tags: Readonly<Record<string, string>>;
  readonly solution: string;
  readonly solutionType: string;
  readonly cves: readonly string[];
  readonly urls: readonly string[];
  readonly description: string;
}

/** OpenVAS packs extra details into one "key=value|key=value" string. */
export function parseTags(raw: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    raw
      .split("|")
      .map((part) => [part.slice(0, part.indexOf("=")).trim(), part.slice(part.indexOf("=") + 1).trim()] as const)
      .filter(([key]) => key.length > 0),
  );
}

export function parseResults(xml: string): readonly OpenvasResult[] {
  return nodes(child(readAnswer(xml).node, "result")).map((result) => {
    const nvt = child(result, "nvt");
    const refs = nodes(child(child(nvt, "refs"), "ref"));
    const refIds = (type: string): readonly string[] => refs.filter((ref) => attr(ref, "type").toLowerCase() === type).map((ref) => attr(ref, "id"));
    const solution = child(nvt, "solution");
    return {
      oid: attr(nvt, "oid"),
      name: text(child(nvt, "name")) || text(child(result, "name")),
      host: text(child(result, "host")),
      port: text(child(result, "port")) || "general",
      score: Number(text(child(result, "severity"))) || 0,
      tags: parseTags(text(child(nvt, "tags"))),
      solution: text(solution),
      solutionType: attr(solution, "type"),
      cves: refIds("cve"),
      urls: refIds("url").filter((url) => url.startsWith("https://")),
      description: text(child(result, "description")),
    };
  });
}

/** CVSS score to our severity. Zero-score results are log entries; the getResults filter leaves them out. */
export function severityOf(score: number): Severity {
  if (score >= CRITICAL_SCORE) return "critical";
  if (score >= HIGH_SCORE) return "high";
  if (score >= MEDIUM_SCORE) return "medium";
  return score > 0 ? "low" : "info";
}

const SOLUTION_LEAD: Readonly<Record<string, string>> = {
  VendorFix: "Install the vendor's update.",
  Mitigation: "Apply this workaround until an update is out.",
  Workaround: "Apply this workaround until an update is out.",
  WillNotFix: "The vendor won't fix this. Remove or replace the software, or block the port.",
  NoneAvailable: "No fix is out yet. Block the port from the internet if you can.",
};

const clip = (value: string, max: number): string => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** Turns OpenVAS results into findings, one per test and port. */
export function openvasFindings(results: readonly OpenvasResult[]): readonly FindingInput[] {
  const seen = new Map<string, FindingInput>();
  results
    .filter((result) => result.oid && result.score > 0)
    .forEach((result) => {
      const fingerprint = `openvas:${result.oid}:${result.port}`;
      if (seen.has(fingerprint)) return;
      const summary = [result.tags.summary, result.tags.impact].filter(Boolean).join(" ");
      const lead = SOLUTION_LEAD[result.solutionType];
      const steps = [lead, result.solution || result.tags.solution, "Run the scan again to check the fix."].filter((step): step is string => Boolean(step));
      seen.set(fingerprint, {
        fingerprint,
        scanner: "openvas",
        severity: severityOf(result.score),
        title: result.name,
        summary: clip(summary || "OpenVAS found a known problem on this server.", MAX_TEXT),
        fix: { steps: steps.map((step) => clip(step, MAX_TEXT)) },
        evidence: clip([`Found on ${result.host || "the host"}, port ${result.port}. CVSS ${result.score.toFixed(1)}.`, result.description].filter(Boolean).join("\n"), MAX_EVIDENCE),
        refs: [...result.cves.map((cve) => `https://nvd.nist.gov/vuln/detail/${cve}`), ...result.urls].slice(0, MAX_REFS),
        cvss: { score: result.score, vector: result.tags.cvss_base_vector ?? "" },
        cves: result.cves,
      });
    });
  return [...seen.values()];
}
