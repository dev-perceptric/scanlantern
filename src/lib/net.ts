import { BlockList, isIP } from "node:net";
import { promises as dns } from "node:dns";
import { parse } from "tldts";

const IPV4 = 4;
const IPV6 = 6;
const MAX_HOST_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;
const MAPPED_V4_PREFIX = "::ffff:";

// Ranges no scan may ever touch: private networks, loopback, link-local (cloud metadata), test nets, multicast.
const BLOCKED_V4 = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24",
  "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24",
  "224.0.0.0/4", "240.0.0.0/4",
] as const;
const BLOCKED_V6 = [
  "::/128", "::1/128", "64:ff9b::/96", "100::/64", "2001:db8::/32", "2001::/23", "fc00::/7", "fe80::/10", "ff00::/8",
] as const;

const blocked = new BlockList();
BLOCKED_V4.forEach((cidr) => {
  const [address, prefix] = cidr.split("/");
  blocked.addSubnet(address, Number(prefix), "ipv4");
});
BLOCKED_V6.forEach((cidr) => {
  const [address, prefix] = cidr.split("/");
  blocked.addSubnet(address, Number(prefix), "ipv6");
});

/** Our own servers, plus anything in BLOCKED_IPS. Scanning these would let a customer probe our infrastructure. */
function extraBlocked(): ReadonlySet<string> {
  const list = [process.env.SERVER_IP ?? "", ...(process.env.BLOCKED_IPS ?? "").split(",")];
  return new Set(list.map((entry) => entry.trim()).filter(Boolean));
}

export function isPublicIp(ip: string): boolean {
  const version = isIP(ip);
  if (!version) return false;
  if (extraBlocked().has(ip)) return false;
  if (version === IPV6 && ip.toLowerCase().startsWith(MAPPED_V4_PREFIX)) return isPublicIp(ip.slice(MAPPED_V4_PREFIX.length));
  return !blocked.check(ip, version === IPV4 ? "ipv4" : "ipv6");
}

export class HostError extends Error {}

// Accepts lowercase letters, digits, dots and hyphens only: "app.example.com" matches, "exa_mple.com" doesn't.
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z0-9.-%5D%2B%24&testString=app.example.com%0Aexa_mple.com
const HOST_CHARS = /^[a-z0-9.-]+$/;

const validLabel = (label: string): boolean =>
  Boolean(label) && label.length <= MAX_LABEL_LENGTH && !label.startsWith("-") && !label.endsWith("-");

/** True for a lowercase host name made of valid labels, like "app.example.com". */
export const isHostName = (host: string): boolean =>
  host.length <= MAX_HOST_LENGTH && HOST_CHARS.test(host) && host.split(".").every(validLabel);

/** Turns user input like "https://Example.com/path" into "example.com", or throws HostError. */
export function normalizeHost(input: string): string {
  const raw = input.trim().toLowerCase();
  if (!raw) throw new HostError("Enter a domain name, like example.com.");
  let hostname: string;
  try {
    hostname = new URL(raw.includes("://") ? raw : `http://${raw}`).hostname;
  } catch {
    throw new HostError("That doesn't look like a valid domain name.");
  }
  const host = hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
  if (isIP(host) || host.startsWith("[")) throw new HostError("IP addresses aren't supported yet. Enter a domain name.");
  if (!isHostName(host)) throw new HostError("That doesn't look like a valid domain name.");
  const parsed = parse(host);
  if (!parsed.domain || !parsed.isIcann) throw new HostError("That domain doesn't have a public ending like .com or .io.");
  return host;
}

/** The registrable domain, e.g. "app.example.co.uk" -> "example.co.uk". */
export function rootDomain(host: string): string {
  return parse(host).domain ?? host;
}

/** Resolves a host and checks every address is public. Throws HostError if not. */
export async function resolvePublic(host: string): Promise<readonly string[]> {
  const [v4, v6] = await Promise.all([
    dns.resolve4(host).catch((): string[] => []),
    dns.resolve6(host).catch((): string[] => []),
  ]);
  const ips = [...v4, ...v6];
  if (!ips.length) throw new HostError(`${host} doesn't point to any address.`);
  const bad = ips.filter((ip) => !isPublicIp(ip));
  if (bad.length) throw new HostError(`${host} points to an address that can't be scanned (${bad.join(", ")}).`);
  return ips;
}
