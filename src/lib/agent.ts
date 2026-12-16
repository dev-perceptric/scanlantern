// Internal agents: tokens, the private networks they may scan, the ports they check, and how their reports become findings.
import { z } from "zod";
import type { FindingInput, Severity } from "./findings";
import type { PortDepth } from "./plans";

// ---------- Tokens ----------

/** Every agent token starts with this, so people (and secret scanners) can tell what it is. */
export const TOKEN_PREFIX = "sla_";
const UUID_LENGTH = 36;

/** The token the agent sends: "sla_<agent id>.<secret>". The server keeps only a hash of the secret. */
export const agentToken = (agentId: string, secret: string): string => `${TOKEN_PREFIX}${agentId}.${secret}`;

/** Splits a token from an "Authorization: Bearer ..." header. Undefined when it isn't one of ours. */
export function parseToken(header: string | null): { readonly agentId: string; readonly secret: string } | undefined {
  const token = (header ?? "").replace("Bearer ", "").trim();
  if (!token.startsWith(TOKEN_PREFIX)) return undefined;
  const agentId = token.slice(TOKEN_PREFIX.length, TOKEN_PREFIX.length + UUID_LENGTH);
  const secret = token.slice(TOKEN_PREFIX.length + UUID_LENGTH + 1);
  return token[TOKEN_PREFIX.length + UUID_LENGTH] === "." && secret ? { agentId, secret } : undefined;
}

/** An agent that checked in within this time counts as online. It checks in every 30 seconds. */
export const ONLINE_SECONDS = 120;

/** Download names, in the order shown. The file names match what the web image builds into /downloads/agent. */
export const AGENT_DOWNLOADS: readonly { readonly label: string; readonly file: string }[] = [
  { label: "Linux (x86-64)", file: "scanlantern-agent-linux-amd64" },
  { label: "Linux (ARM64, Raspberry Pi)", file: "scanlantern-agent-linux-arm64" },
  { label: "Windows (x86-64)", file: "scanlantern-agent-windows-amd64.exe" },
  { label: "macOS (Apple silicon)", file: "scanlantern-agent-darwin-arm64" },
  { label: "macOS (Intel)", file: "scanlantern-agent-darwin-amd64" },
];

// ---------- Networks ----------

const OCTETS = 4;
const OCTET_MAX = 255;
const BITS = 32;
/** The biggest network one target can be: a /22, which is 1,024 addresses. */
export const MIN_PREFIX = 22;
const SHIFT_BYTE = 8;
const BINARY = 2;

/** Private IPv4 ranges an agent may scan: 10/8, 172.16/12, 192.168/16 and carrier-grade NAT 100.64/10. */
const PRIVATE_RANGES: readonly (readonly [string, number])[] = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"].map((range) => {
  const [start = "", prefix = ""] = range.split("/");
  return [start, Number(prefix)] as const;
});

/** "10.1.2.3" to a number, or undefined when it isn't a plain IPv4 address. */
export function ipToNumber(ip: string): number | undefined {
  const parts = ip.split(".");
  if (parts.length !== OCTETS) return undefined;
  const numbers = parts.map((part) => (part !== "" && [...part].every((char) => char >= "0" && char <= "9") ? Number(part) : Number.NaN));
  if (numbers.some((value) => !Number.isInteger(value) || value > OCTET_MAX)) return undefined;
  return numbers.reduce((total, value) => total * (OCTET_MAX + 1) + value, 0);
}

export const numberToIp = (value: number): string =>
  Array.from({ length: OCTETS }, (_, index) => Math.floor(value / BINARY ** (SHIFT_BYTE * (OCTETS - 1 - index))) % (OCTET_MAX + 1)).join(".");

const blockSize = (prefix: number): number => BINARY ** (BITS - prefix);

/** The first address of the block that holds `value`. */
const networkStart = (value: number, prefix: number): number => value - (value % blockSize(prefix));

function inRange(value: number, start: number, prefix: number): boolean {
  return value >= start && value < start + blockSize(prefix);
}

export const isPrivateIp = (ip: string): boolean => {
  const value = ipToNumber(ip);
  return value !== undefined && PRIVATE_RANGES.some(([start, prefix]) => inRange(value, ipToNumber(start) ?? -1, prefix));
};

export type NetworkCheck = { readonly ok: true; readonly network: string } | { readonly ok: false; readonly error: string };

/** Checks a network someone typed: one private IPv4 address or a private range up to a /22. Returns it tidied, like "10.0.0.0/24". */
export function parseNetwork(input: string): NetworkCheck {
  const [ip = "", prefixText = String(BITS), extra] = input.trim().split("/");
  const value = ipToNumber(ip);
  const prefix = Number(prefixText);
  if (extra !== undefined || value === undefined || !Number.isInteger(prefix) || prefix < 0 || prefix > BITS) {
    return { ok: false, error: "Type one IPv4 address like 10.0.0.5, or a range like 10.0.0.0/24." };
  }
  if (prefix < MIN_PREFIX) return { ok: false, error: `That range is too big. Split it into /${MIN_PREFIX} ranges (1,024 addresses each) or smaller.` };
  const start = networkStart(value, prefix);
  const end = start + blockSize(prefix) - 1;
  if (!isPrivateIp(numberToIp(start)) || !isPrivateIp(numberToIp(end))) {
    return { ok: false, error: "Agents only scan private networks: 10.x, 172.16 to 172.31, 192.168.x and 100.64 to 100.127. Add public servers as normal targets." };
  }
  return { ok: true, network: `${numberToIp(start)}/${prefix}` };
}

/** True when the address is inside the network, like 10.0.0.7 in 10.0.0.0/24. */
export function ipInNetwork(ip: string, network: string): boolean {
  const [start = "", prefix = String(BITS)] = network.split("/");
  const value = ipToNumber(ip);
  const first = ipToNumber(start);
  return value !== undefined && first !== undefined && inRange(value, first, Number(prefix));
}

/** How many addresses a network holds. */
export const networkSize = (network: string): number => blockSize(Number(network.split("/")[1] ?? BITS));

// ---------- Ports ----------

/** "22 80 443" to [22, 80, 443]. Port tables are written as text so they read like a list. */
function portList(text: string): readonly number[] {
  return text.split(" ").filter(Boolean).map(Number);
}

/** Ports the agent tries first to see which addresses have a device. A refused connection counts too: something answered. */
export const DISCOVERY_PORTS: readonly number[] = portList("22 80 443 445 3389 135 139 8080 53 21 23 25 515 631 9100 554 5000 8443");

/** Common services on office and server networks: printers, cameras, NAS boxes, databases, remote access and admin panels. */
const COMMON_INTERNAL_PORTS: readonly number[] = portList(
  "21 22 23 25 53 69 80 81 88 110 111 135 139 143 161 389 443 445 465 512 513 514 515 548 554 587 593 631 636 873 902 993 995 1080 1194 1433 " +
  "1521 1723 1883 2049 2179 2375 2376 2379 3000 3128 3260 3268 3306 3389 4443 4786 5000 5001 5060 5432 5601 5672 5900 5901 5985 5986 6000 6379 " +
  "6443 7001 8000 8008 8009 8080 8081 8088 8443 8834 8888 9000 9090 9100 9200 9300 9443 10000 10250 11211 15672 27017 32400 49152",
);

const LOW_PORTS_END = 1024;

/** The ports the agent checks on every device it finds. Full plans also check every port from 1 to 1024. */
export function agentPorts(depth: PortDepth): readonly number[] {
  const low = depth === "full" ? Array.from({ length: LOW_PORTS_END }, (_, index) => index + 1) : [];
  return [...new Set([...low, ...COMMON_INTERNAL_PORTS])].sort((a, b) => a - b);
}

// ---------- Reports ----------

const MAX_PORT = 65_535;
const MAX_HOSTS = 1024;
const MAX_PORTS_PER_HOST = 2000;
const MAX_BANNER = 200;
const MAX_NAME = 255;
const MAX_ERROR = 1000;
const MAX_TEXT = 60;

export const AgentHello = z.object({
  version: z.string().max(MAX_TEXT).default(""),
  hostname: z.string().max(MAX_NAME).default(""),
  os: z.string().max(MAX_TEXT).default(""),
});

export const AgentReport = z.object({
  hosts: z
    .array(
      z.object({
        ip: z.string().max(MAX_TEXT),
        name: z.string().max(MAX_NAME).default(""),
        ports: z.array(z.object({ port: z.number().int().min(1).max(MAX_PORT), banner: z.string().max(MAX_BANNER).default("") })).max(MAX_PORTS_PER_HOST),
      }),
    )
    .max(MAX_HOSTS),
  error: z.string().max(MAX_ERROR).default(""),
});
export type AgentReport = z.infer<typeof AgentReport>;
export type AgentHost = AgentReport["hosts"][number];

/** The job the agent gets: one network, the ports to check, and how long it may take. */
export interface AgentJob {
  readonly scanId: string;
  readonly network: string;
  readonly discoveryPorts: readonly number[];
  readonly ports: readonly number[];
  readonly timeoutSeconds: number;
}

// ---------- Findings ----------

interface Risky {
  readonly name: string;
  readonly severity: Severity;
  readonly why: string;
}

/** Services that are risky even inside a private network. Normal office services (file sharing, RDP, printers) are listed, not flagged. */
const INTERNAL_RISKY: Readonly<Record<string, Risky>> = {
  "21": { name: "FTP", severity: "medium", why: "FTP sends passwords and files without encryption. Anyone on the same network can read them." },
  "23": { name: "Telnet", severity: "high", why: "Telnet sends logins in plain text. Malware that gets onto one computer uses it to spread to routers and devices." },
  "512": { name: "rexec", severity: "high", why: "rexec is a very old remote login service with no encryption. Nothing should use it today." },
  "513": { name: "rlogin", severity: "high", why: "rlogin is a very old remote login service with no encryption and weak trust rules." },
  "514": { name: "rsh", severity: "high", why: "rsh is a very old remote shell with no encryption and weak trust rules." },
  "2375": { name: "Docker API without TLS", severity: "critical", why: "Anyone on the network who reaches this port can run programs on the machine with full control." },
  "2379": { name: "etcd", severity: "high", why: "etcd often stores passwords and cluster secrets. Only the cluster itself should reach it." },
  "5900": { name: "VNC", severity: "medium", why: "VNC often uses weak or no passwords and gives full control of the screen." },
  "6379": { name: "Redis", severity: "high", why: "Redis has no password by default. Attackers on the network use it to read data and take over the machine." },
  "9200": { name: "Elasticsearch", severity: "medium", why: "Elasticsearch often has no login, so anyone on the network can read or delete its data." },
  "10250": { name: "Kubernetes kubelet", severity: "high", why: "An open kubelet can let anyone on the network run programs inside your cluster." },
  "11211": { name: "Memcached", severity: "medium", why: "Memcached has no login, so anyone on the network can read the cached data." },
  "27017": { name: "MongoDB", severity: "high", why: "MongoDB servers without a login are a top cause of data leaks and ransom attacks." },
};

const INTERNAL_FIX_STEPS = [
  "Turn the service off if nobody needs it.",
  "If it's needed, let only the machines that use it connect, with the device's firewall or your network rules.",
  "Turn on a password and encryption if the service has them.",
  "Run the agent scan again to check the fix.",
];

const MAX_EVIDENCE = 6000;

const portText = (port: AgentHost["ports"][number]): string => (port.banner ? `${port.port} (${port.banner})` : String(port.port));

const hostLabel = (host: AgentHost): string => (host.name ? `${host.ip} (${host.name})` : host.ip);

/** One finding per risky service per device, plus one list of every device and open port on the network. */
export function agentFindings(network: string, hosts: readonly AgentHost[]): readonly FindingInput[] {
  const inside = hosts.filter((host) => ipInNetwork(host.ip, network));
  const risky = inside.flatMap((host) =>
    host.ports.flatMap((port): FindingInput[] => {
      const entry = INTERNAL_RISKY[String(port.port)];
      if (!entry) return [];
      return [{
        fingerprint: `agent:${host.ip}:${port.port}`,
        scanner: "agent",
        severity: entry.severity,
        title: `${entry.name} is open on ${host.ip} (port ${port.port})`,
        summary: entry.why,
        fix: { steps: INTERNAL_FIX_STEPS },
        evidence: [`${hostLabel(host)} accepted a connection on port ${port.port} from the agent.`, port.banner ? `It said: ${port.banner}` : ""].filter(Boolean).join("\n"),
        refs: [],
      }];
    }),
  );
  if (!inside.length) return risky;
  const lines = inside.map((host) => `${hostLabel(host)}: ${host.ports.length ? host.ports.map(portText).join(", ") : "no open ports in the list"}`);
  const evidence = lines.join("\n");
  const inventory: FindingInput = {
    fingerprint: "agent:inventory",
    scanner: "agent",
    severity: "info",
    title: `${inside.length} device${inside.length === 1 ? "" : "s"} found on ${network}`,
    summary: "The agent found these devices and open ports. Check that you know every one. Unknown devices and services are how attackers get in and move around.",
    fix: { steps: ["Go through the list and confirm each device is yours.", "Close ports that nobody uses.", "Remove or isolate devices you don't recognize."] },
    evidence: evidence.length > MAX_EVIDENCE ? `${evidence.slice(0, MAX_EVIDENCE)}\n…and more` : evidence,
    refs: [],
  };
  return [...risky, inventory];
}
