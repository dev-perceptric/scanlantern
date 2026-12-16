// Reading Nessus results: the .nessus (v2) XML file that Nessus, Nessus Manager and Tenable export.
import { isIP } from "node:net";
import { XMLParser } from "fast-xml-parser";
import { cvssScore, type FindingInput, type Severity } from "./findings";

/** Largest .nessus file we read, from an upload or the API. */
export const MAX_NESSUS_BYTES = 25_165_824; // 24 MB, under the server action body limit in next.config.ts
const MAX_TITLE = 200;
const MAX_SUMMARY = 600;
const MAX_STEP = 500;
const MAX_STEPS = 8;
const MAX_EVIDENCE = 2000;
const MAX_CVE_LINKS = 10;
const MAX_SEE_ALSO = 5;
const NO_FIX = "Tenable's page for this check explains how to fix it.";

/** Nessus severity numbers, 0 to 4. 0 is information only, which we leave out. */
const SEVERITY_BY_NUMBER: Readonly<Record<string, Severity>> = { "1": "low", "2": "medium", "3": "high", "4": "critical" };

/** One host in the file, with the problems Nessus found on it. */
export interface NessusHost {
  /** The address findings are keyed by: the IP when Nessus knows it, otherwise the name it scanned. */
  readonly key: string;
  readonly ip: string | undefined;
  /** Every name Nessus has for the host, lowercased: the one it scanned, its DNS name and its hostname. */
  readonly names: readonly string[];
  readonly findings: readonly FindingInput[];
}

export interface NessusReport {
  readonly name: string;
  readonly hosts: readonly NessusHost[];
}

export class NessusError extends Error {}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ["ReportHost", "ReportItem", "tag", "cve", "see_also"].includes(name),
});

type Node = Readonly<Record<string, unknown>>;

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);
const nodes = (value: unknown): readonly Node[] => (Array.isArray(value) ? value.filter(isNode) : []);

/** Text of a child: a plain string, or the text part of an element with attributes. */
function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (isNode(value) && typeof value["#text"] === "string") return value["#text"];
  return "";
}

const texts = (value: unknown): readonly string[] => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const attr = (node: Node, name: string): string => text(node[`@${name}`]);
const cut = (value: string, max: number): string => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** The HostProperties tags as name -> value. */
function properties(host: Node): ReadonlyMap<string, string> {
  const props = isNode(host.HostProperties) ? host.HostProperties : {};
  return new Map(nodes(props.tag).map((tag) => [attr(tag, "name"), text(tag)]));
}

/** Solution text as fix steps: one step per line, as Nessus writes them. */
function fixSteps(solution: string): readonly string[] {
  const lines = solution.split("\n").map((line) => line.trim()).filter((line) => line && line.toLowerCase() !== "n/a");
  return lines.length ? lines.slice(0, MAX_STEPS).map((line) => cut(line, MAX_STEP)) : [NO_FIX];
}

const isWebLink = (value: string): boolean => value.startsWith("https://") || value.startsWith("http://");

function references(pluginId: string, item: Node): readonly string[] {
  const cves = texts(item.cve).slice(0, MAX_CVE_LINKS).map((cve) => `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve)}`);
  // Nessus puts several links in one see_also element, one per line.
  const seeAlso = texts(item.see_also).flatMap((block) => block.split("\n")).map((line) => line.trim()).filter(isWebLink).slice(0, MAX_SEE_ALSO);
  return [`https://www.tenable.com/plugins/nessus/${encodeURIComponent(pluginId)}`, ...cves, ...seeAlso];
}

/** CVSS v3 when the plugin has it, else v2, plus the plugin's CVE ids. */
function nessusScores(item: Node): Pick<FindingInput, "cvss" | "cves"> {
  const v3 = cvssScore(text(item.cvss3_base_score));
  const v2 = cvssScore(text(item.cvss_base_score));
  const cves = texts(item.cve).slice(0, MAX_CVE_LINKS);
  if (v3) return { cvss: { score: v3, vector: text(item.cvss3_vector) }, cves };
  return v2 ? { cvss: { score: v2, vector: text(item.cvss_vector) }, cves } : { cves };
}

function toFinding(key: string, item: Node): FindingInput | undefined {
  const severity = SEVERITY_BY_NUMBER[attr(item, "severity")];
  const pluginId = attr(item, "pluginID");
  if (!severity || !pluginId) return undefined;
  const port = attr(item, "port") || "0";
  const protocol = attr(item, "protocol") || "tcp";
  const service = attr(item, "svc_name");
  const where = port === "0" ? `Host ${key}` : `Host ${key}, port ${port}/${protocol}${service ? ` (${service})` : ""}`;
  const output = text(item.plugin_output);
  return {
    fingerprint: `nessus:${key}:${pluginId}:${port}/${protocol}`,
    scanner: "nessus",
    severity,
    title: cut(attr(item, "pluginName") || text(item.plugin_name) || `Nessus check ${pluginId}`, MAX_TITLE),
    summary: cut(text(item.synopsis) || text(item.description), MAX_SUMMARY),
    fix: { steps: fixSteps(text(item.solution)) },
    evidence: cut(output ? `${where}\n${output}` : where, MAX_EVIDENCE),
    refs: references(pluginId, item),
    ...nessusScores(item),
  };
}

function toHost(host: Node): NessusHost {
  const props = properties(host);
  const scanned = attr(host, "name").toLowerCase();
  const ip = [props.get("host-ip") ?? "", scanned].find((value) => isIP(value));
  const names = [scanned, props.get("host-fqdn") ?? "", props.get("hostname") ?? ""].map((name) => name.toLowerCase()).filter(Boolean);
  const key = ip ?? scanned;
  const findings = nodes(host.ReportItem).flatMap((item) => toFinding(key, item) ?? []);
  return { key, ip, names: [...new Set(names)], findings };
}

/** Reads a .nessus file. Throws NessusError when it isn't one. */
export function parseNessus(xml: string): NessusReport {
  // A .nessus file never declares entities. Refusing them stops "billion laughs" style files.
  if (xml.includes("<!ENTITY")) throw new NessusError("That file has XML entities, which .nessus files never use.");
  const parsed: unknown = (() => {
    try {
      return parser.parse(xml);
    } catch {
      throw new NessusError("That file isn't valid XML.");
    }
  })();
  const root = isNode(parsed) && isNode(parsed.NessusClientData_v2) ? parsed.NessusClientData_v2 : undefined;
  if (!root) throw new NessusError("That isn't a .nessus file. In Nessus, open the scan, pick Export and choose Nessus.");
  const report = isNode(root.Report) ? root.Report : {};
  return { name: attr(report, "name"), hosts: nodes(report.ReportHost).map(toHost) };
}

/** Where findings for a host are kept: every fingerprint for it starts with this. */
export const hostPrefix = (key: string): string => `nessus:${key}:`;
