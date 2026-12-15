// Runs the outside tools (subfinder, naabu, testssl.sh, nuclei) and turns their output into findings or names.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nucleiFix, portEntry, sslEntry } from "../src/lib/fixes";
import { isSeverity, type FindingInput } from "../src/lib/findings";
import type { FoundName } from "../src/lib/subdomains";

const PORT_TIMEOUT_MS = 600_000;
const SSL_TIMEOUT_MS = 900_000;
const NUCLEI_TIMEOUT_MS = 1_800_000;
const SUBFINDER_TIMEOUT_MS = 300_000;
const SUBFINDER_MAX_MINUTES = "3";
const SUBFINDER_SOURCE_TIMEOUT_S = "20";
const MAX_OUTPUT_BYTES = 20_000_000;
const MAX_EVIDENCE = 2000;
const USER_AGENT = "ScanLantern/1.0 (+https://scanlantern.com/scanner)";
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

export async function scanPorts(ip: string): Promise<readonly FindingInput[]> {
  const { stdout, stderr, code } = await run("naabu", ["-host", ip, "-top-ports", "1000", "-scan-type", "c", "-json", "-silent", "-rate", "300", "-retries", "1", "-disable-update-check"], PORT_TIMEOUT_MS);
  if (code !== 0 && !stdout) throw new Error(`port scan failed: ${stderr.slice(0, MAX_EVIDENCE)}`);
  const ports = [...new Set(jsonLines(stdout).map((row) => Number(row.port)).filter((port) => Number.isInteger(port) && port > 0))].sort((a, b) => a - b);
  return ports.map((port) => {
    const entry = portEntry(port);
    return {
      fingerprint: `ports:${port}`,
      scanner: "ports",
      severity: entry.severity,
      title: entry.title,
      summary: entry.summary,
      fix: entry.fix,
      evidence: `${ip}:${port}/tcp answered a connection from the internet.`,
      refs: entry.refs ?? [],
    };
  });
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
    });
  });
  return [...seen.values()];
}
