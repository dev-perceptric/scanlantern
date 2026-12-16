// Runs the outside tools (subfinder, naabu, nmap, ZAP, testssl.sh, nuclei) and turns their output into findings or names.
import { spawn } from "node:child_process";
import { createSocket } from "node:dgram";
import { isIPv6 } from "node:net";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nucleiFix, portEntry, sslEntry, udpEntry } from "../src/lib/fixes";
import type { PortDepth } from "../src/lib/plans";
import { describeService, isOpenResolver, parseGrepable, probeBytes, UDP_PORTS, type Service } from "../src/lib/ports";
import { cvssScore, isSeverity, type FindingInput } from "../src/lib/findings";
import type { ApiKind, ApiSetup } from "../src/lib/api";
import { safeGet } from "../src/lib/checks/http";
import { SCAN_USER_AGENT } from "../src/lib/scanner-info";
import { loginSecrets, redact, type LoginSetup } from "../src/lib/login";
import type { FoundName } from "../src/lib/subdomains";
import { zapFindings, zapPlan, type ZapApi, type ZapMode, type ZapReport } from "../src/lib/zap";

const PORT_TIMEOUT_MS = 900_000;
const NMAP_TIMEOUT_MS = 600_000;
const DNS_PORT = 53;
const SSL_TIMEOUT_MS = 900_000;
const NUCLEI_TIMEOUT_MS = 1_800_000;
const SUBFINDER_TIMEOUT_MS = 300_000;
const SUBFINDER_MAX_MINUTES = "3";
const SUBFINDER_SOURCE_TIMEOUT_S = "20";
const MAX_OUTPUT_BYTES = 20_000_000;
const MAX_EVIDENCE = 2000;
const USER_AGENT = SCAN_USER_AGENT;
const TESTSSL = process.env.TESTSSL_PATH ?? "testssl.sh";

interface RunResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs a program without a shell, with a hard time limit. */
export function run(cmd: string, args: readonly string[], timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const size = { bytes: 0 };
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      size.bytes += chunk.length;
      if (size.bytes <= MAX_OUTPUT_BYTES) out.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
  });
}

function jsonLines(text: string): readonly Record<string, unknown>[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("{"))
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>]; // each scanner writes one JSON object per line
      } catch {
        return [];
      }
    });
}

// ---------- Subdomains (subfinder) ----------

/** Asks public sources (certificate logs, passive DNS) for names under the domain. Sends nothing to the domain itself. */
export async function findSubdomains(domain: string): Promise<readonly FoundName[]> {
  const { stdout, stderr, code } = await run(
    "subfinder",
    ["-d", domain, "-silent", "-oJ", "-cs", "-max-time", SUBFINDER_MAX_MINUTES, "-timeout", SUBFINDER_SOURCE_TIMEOUT_S, "-disable-update-check"],
    SUBFINDER_TIMEOUT_MS,
  );
  if (code !== 0 && !stdout) throw new Error(`subdomain search failed: ${stderr.slice(0, MAX_EVIDENCE)}`);
  return jsonLines(stdout).map((row) => ({ host: String(row.host ?? ""), sources: asStrings(row.sources) }));
}

// ---------- Ports ----------

const NAABU_ARGS: Readonly<Record<PortDepth, readonly string[]>> = {
  top: ["-top-ports", "1000", "-rate", "300", "-c", "50"],
  full: ["-p", "-", "-rate", "1000", "-c", "500"],
};
const MAX_OPEN_PORTS = 200;
const UDP_WAIT_MS = 2500;
const UDP_TRIES = 2;

/** Finds open TCP ports with naabu, asks Nmap what runs on them, and on full scans checks common UDP services too. */
export async function scanPorts(ip: string, depth: PortDepth): Promise<readonly FindingInput[]> {
  const ports = await openTcpPorts(ip, depth);
  if (ports.length > MAX_OPEN_PORTS) return [everyPortOpen(ip, ports.length)];
  const [services, udp] = await Promise.all([serviceNames(ip, ports), depth === "full" ? scanUdp(ip) : Promise.resolve([])]);
  return [...ports.map((port) => tcpFinding(ip, port, services.get(port))), ...udp];
}

async function openTcpPorts(ip: string, depth: PortDepth): Promise<readonly number[]> {
  const args = ["-host", ip, ...NAABU_ARGS[depth], "-scan-type", "c", "-json", "-silent", "-retries", "1", "-disable-update-check"];
  const { stdout, stderr, code } = await run("naabu", args, PORT_TIMEOUT_MS);
  if (code !== 0 && !stdout) throw new Error(`port scan failed: ${stderr.slice(0, MAX_EVIDENCE)}`);
  return [...new Set(jsonLines(stdout).map((row) => Number(row.port)).filter((port) => Number.isInteger(port) && port > 0))].sort((a, b) => a - b);
}

/** Nmap service and version detection on ports already known to be open. Returns an empty map if Nmap fails. */
async function serviceNames(ip: string, ports: readonly number[]): Promise<ReadonlyMap<number, Service>> {
  if (!ports.length) return new Map();
  const args = ["-sT", "-sV", "-Pn", "-n", "--version-intensity", "5", "--host-timeout", "8m", "-p", ports.join(","), "-oG", "-", ip];
  const result = await run("nmap", args, NMAP_TIMEOUT_MS).catch(() => undefined);
  return result ? parseGrepable(result.stdout) : new Map();
}

function tcpFinding(ip: string, port: number, service: Service | undefined): FindingInput {
  const entry = portEntry(port, service?.name ?? "");
  const what = describeService(service);
  return {
    fingerprint: `ports:${port}`,
    scanner: "ports",
    severity: entry.severity,
    title: entry.title,
    summary: entry.summary,
    fix: entry.fix,
    evidence: [`${ip}:${port}/tcp answered a connection from the internet.`, what].filter(Boolean).join(" "),
    refs: entry.refs ?? [],
  };
}

/** Some firewalls answer on every port to confuse scanners. One finding says so instead of thousands. */
function everyPortOpen(ip: string, count: number): FindingInput {
  return {
    fingerprint: "ports:all-open",
    scanner: "ports",
    severity: "info",
    title: "This server answers on almost every port",
    summary: "A firewall or proxy in front of the server accepts every connection, so the scan can't tell which services are real.",
    fix: { steps: ["Nothing to do if you set this up on purpose.", "If you didn't, check your firewall or hosting provider's DDoS protection settings."] },
    evidence: `${count} TCP ports on ${ip} accepted a connection.`,
    refs: [],
  };
}

/** Sends a real request to each common UDP service. Only services that reply are reported. */
export async function scanUdp(ip: string): Promise<readonly FindingInput[]> {
  const replies = await Promise.all(UDP_PORTS.map(async (port) => ({ port, reply: await askUdp(ip, port, UDP_TRIES) })));
  return replies.flatMap(({ port, reply }) => {
    if (!reply) return [];
    const openResolver = port === DNS_PORT && isOpenResolver(reply);
    const entry = udpEntry(port, openResolver);
    return [{
      fingerprint: openResolver ? "ports:udp:53:open-resolver" : `ports:udp:${port}`,
      scanner: "ports",
      severity: entry.severity,
      title: entry.title,
      summary: entry.summary,
      fix: entry.fix,
      evidence: `${ip}:${port}/udp sent back ${reply.length} bytes when asked from the internet.`,
      refs: entry.refs ?? [],
    }];
  });
}

/** Sends one probe and waits for a reply, trying again once. Resolves undefined when nothing answers. */
async function askUdp(ip: string, port: number, tries: number): Promise<Buffer | undefined> {
  const reply = await udpOnce(ip, port);
  return reply ?? (tries > 1 ? askUdp(ip, port, tries - 1) : undefined);
}

function udpOnce(ip: string, port: number): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    const socket = createSocket(isIPv6(ip) ? "udp6" : "udp4");
    const state = { open: true };
    const done = (reply: Buffer | undefined): void => {
      if (!state.open) return;
      state.open = false;
      clearTimeout(timer);
      socket.close();
      resolve(reply);
    };
    const timer = setTimeout(() => done(undefined), UDP_WAIT_MS);
    socket.on("message", (message) => done(message));
    socket.on("error", () => done(undefined));
    socket.connect(port, ip, () => {
      if (state.open) socket.send(probeBytes(port), (error) => error && done(undefined));
    });
  });
}

// ---------- OWASP ZAP (crawl, attack and API scans) ----------

const ZAP_JAR = process.env.ZAP_JAR ?? "/opt/zap/zap.jar";
const ZAP_HEAP = process.env.ZAP_HEAP ?? "-Xmx1g";
const ZAP_CRAWL_TIMEOUT_MS = 900_000;
const ZAP_ATTACK_TIMEOUT_MS = 2_700_000;
const ZAP_TIMEOUT_MS: Readonly<Record<ZapMode, number>> = { zap: ZAP_CRAWL_TIMEOUT_MS, attack: ZAP_ATTACK_TIMEOUT_MS, api: ZAP_ATTACK_TIMEOUT_MS };
/** Lets a test run shorten the attack rules. Unset in production, which uses the 20-minute default. */
const ATTACK_MINUTES_OVERRIDE = Number(process.env.ZAP_ATTACK_MINUTES) || undefined;
const DEFINITION_FILE: Readonly<Record<ApiKind, string>> = { openapi: "api-definition.json", graphql: "schema.graphql" };
const SITE_CHECK_MS = 15_000;
/** The plan file can hold login secrets, so only the scanner user may read it. */
const OWNER_ONLY = 0o600;

/** The address the crawl starts from: HTTPS when it answers, then HTTP. Undefined when there's no website. */
async function websiteUrl(host: string): Promise<string | undefined> {
  const urls = [`https://${host}/`, `http://${host}/`];
  const answers = await Promise.all(urls.map(async (url) => ((await answersAtAll(url)) ? url : undefined)));
  return answers.find(Boolean);
}

async function answersAtAll(url: string): Promise<boolean> {
  try {
    await safeGet(url, { timeoutMs: SITE_CHECK_MS });
    return true;
  } catch {
    return false;
  }
}

async function readIfThere(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return "";
  }
}

/** Crawls the website with ZAP, then runs its passive rules (normal page requests only) or, in attack mode, its attack rules. */
export async function scanZap(host: string, mode: ZapMode = "zap", login?: LoginSetup): Promise<readonly FindingInput[] | "skip"> {
  const start = await websiteUrl(host);
  return start ? runZap(start, mode, undefined, login) : "skip";
}

/** Imports the target's API definition into ZAP, calls every endpoint, then attacks each one. */
export async function scanApi(host: string, api: ApiSetup, login?: LoginSetup): Promise<readonly FindingInput[] | "skip"> {
  if (new URL(api.baseUrl).hostname !== host) return "skip";
  return runZap(api.baseUrl, "api", api, login);
}

/** Scrubs login secrets from a finding, in case a page echoed a token or password back. */
function scrub(finding: FindingInput, secrets: readonly string[]): FindingInput {
  if (!secrets.length) return finding;
  return { ...finding, title: redact(finding.title, secrets), summary: redact(finding.summary, secrets), evidence: redact(finding.evidence, secrets) };
}

/** Writes an uploaded definition next to the plan so ZAP can read it. */
async function zapApi(dir: string, api: ApiSetup | undefined): Promise<ZapApi | undefined> {
  if (!api) return undefined;
  const definitionPath = api.definitionFile ? join(dir, DEFINITION_FILE[api.kind]) : null;
  if (definitionPath) await writeFile(definitionPath, api.definitionFile ?? "");
  return { kind: api.kind, definitionUrl: api.definitionUrl, definitionPath, baseUrl: api.baseUrl };
}

/** Runs ZAP from a start address. Callers check the address first; the worker's firewall blocks private networks too. */
export async function runZap(start: string, mode: ZapMode, api?: ApiSetup, login?: LoginSetup): Promise<readonly FindingInput[]> {
  const dir = await mkdtemp(join(tmpdir(), "zap-"));
  const secrets = loginSecrets(login);
  try {
    const plan = join(dir, "plan.yaml");
    await writeFile(plan, zapPlan(start, dir, USER_AGENT, { mode, attackMinutes: ATTACK_MINUTES_OVERRIDE, api: await zapApi(dir, api), login }), { mode: OWNER_ONLY });
    const args = [ZAP_HEAP, "-Djava.awt.headless=true", "-jar", ZAP_JAR, "-cmd", "-silent", "-dir", join(dir, "home"), "-autorun", plan, "-config", `connection.defaultUserAgent=${USER_AGENT}`];
    const { stdout, stderr } = await run("java", args, ZAP_TIMEOUT_MS[mode]);
    const raw = await readIfThere(join(dir, "zap.json"));
    if (!raw) throw new Error(redact(`ZAP wrote no report: ${(stderr || stdout).slice(-MAX_EVIDENCE)}`, secrets));
    const findings = zapFindings(JSON.parse(raw) as ZapReport, mode); // ZAP's traditional-json report; every field is read as optional
    return findings.map((finding) => scrub(finding, secrets));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- SSL/TLS ----------

const SSL_PORT = "443";
const SSL_REPORT_LEVELS = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export async function scanSsl(host: string, ip: string): Promise<readonly FindingInput[]> {
  const dir = await mkdtemp(join(tmpdir(), "testssl-"));
  const file = join(dir, "out.json");
  try {
    await run(TESTSSL, ["--quiet", "--color", "0", "--warnings", "off", "--fast", "--ip", ip, "--jsonfile", file, `${host}:${SSL_PORT}`], SSL_TIMEOUT_MS);
    const raw = await readFile(file, "utf8").catch(() => "[]");
    const rows = JSON.parse(raw) as readonly Record<string, unknown>[]; // testssl --jsonfile writes a flat array of objects
    return rows
      .filter((row) => SSL_REPORT_LEVELS.has(String(row.severity)) || String(row.id).startsWith("cert_expiration"))
      .filter((row) => String(row.severity) !== "OK" && String(row.severity) !== "INFO")
      .map((row) => {
        const id = String(row.id);
        const entry = sslEntry(id, String(row.severity), String(row.finding ?? ""));
        return {
          fingerprint: `ssl:${id}`,
          scanner: "ssl",
          severity: entry.severity,
          title: entry.title,
          summary: entry.summary,
          fix: entry.fix,
          evidence: `${id}: ${String(row.finding ?? "")}`.slice(0, MAX_EVIDENCE),
          refs: entry.refs ?? [],
        };
      });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- Known flaws (nuclei) ----------

const NUCLEI_ARGS = [
  "-jsonl", "-silent", "-disable-update-check", "-no-color",
  "-severity", "low,medium,high,critical",
  "-etags", "dos,fuzz,intrusive,bruteforce,osint",
  "-ni", "-rl", "50", "-c", "10", "-timeout", "10", "-retries", "1",
  "-H", `User-Agent: ${USER_AGENT}`,
];

function asStrings(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return typeof value === "string" ? [value] : [];
}

/** CVSS and CVE ids from a nuclei template's classification block, when it has them. */
function nucleiScores(classification: unknown): Pick<FindingInput, "cvss" | "cves"> {
  if (typeof classification !== "object" || classification === null) return {};
  const fields = classification as Record<string, unknown>; // nuclei's classification is a plain JSON object
  const score = cvssScore(fields["cvss-score"]);
  const vector = typeof fields["cvss-metrics"] === "string" ? fields["cvss-metrics"] : "";
  return { ...(score ? { cvss: { score, vector } } : {}), cves: asStrings(fields["cve-id"]) };
}

export async function scanNuclei(host: string): Promise<readonly FindingInput[]> {
  const { stdout, stderr, code } = await run("nuclei", ["-u", `https://${host}`, "-u", `http://${host}`, ...NUCLEI_ARGS], NUCLEI_TIMEOUT_MS);
  if (code !== 0 && !stdout) throw new Error(`flaw scan failed: ${stderr.slice(0, MAX_EVIDENCE)}`);
  const seen = new Map<string, FindingInput>();
  jsonLines(stdout).forEach((row) => {
    const info = (row.info ?? {}) as Record<string, unknown>; // nuclei puts template metadata under "info"
    const severity = String(info.severity ?? "info").toLowerCase();
    const templateId = String(row["template-id"] ?? "unknown");
    const matcher = String(row["matcher-name"] ?? "");
    const fingerprint = `nuclei:${templateId}${matcher ? `:${matcher}` : ""}`;
    if (seen.has(fingerprint)) return;
    const extracted = asStrings(row["extracted-results"]).join(", ");
    seen.set(fingerprint, {
      fingerprint,
      scanner: "nuclei",
      severity: isSeverity(severity) ? severity : "info",
      title: String(info.name ?? templateId),
      summary: String(info.description ?? "A known problem was found on this site.").trim(),
      fix: nucleiFix(typeof info.remediation === "string" ? info.remediation : undefined),
      evidence: [`Found at ${String(row["matched-at"] ?? host)}`, extracted ? `Details: ${extracted}` : ""].filter(Boolean).join("\n").slice(0, MAX_EVIDENCE),
      refs: asStrings(info.reference).filter((ref) => ref.startsWith("https://")),
      ...nucleiScores(info.classification),
    });
  });
  return [...seen.values()];
}
