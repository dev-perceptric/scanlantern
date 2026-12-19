import tls from "node:tls";
import type { PeerCertificate, DetailedPeerCertificate, SecureVersion } from "node:tls";

const HTTPS_PORT = 443;
const TIMEOUT_MS = 8_000;
const MAX_CHAIN = 6;

/** OpenSSL hides old protocols and ciphers at its default security level. Level 0 lets us ask for them. */
const ANY_CIPHER = "ALL:@SECLEVEL=0";
/** Ciphers no server should accept today: 3DES (Sweet32), RC4, NULL and EXPORT. */
const WEAK_CIPHERS = "3DES:RC4:NULL:EXPORT:DES:@SECLEVEL=0";

export const TLS_VERSIONS: readonly SecureVersion[] = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"];

export interface ChainLink {
  readonly subject: string;
  readonly issuer: string;
  readonly validTo: string;
}

export interface TlsProbe {
  /** Every protocol version the server agreed to. */
  readonly versions: readonly SecureVersion[];
  /** The weak cipher the server agreed to, if any. */
  readonly weakCipher: string | undefined;
  readonly chain: readonly ChainLink[];
  /** Names the certificate covers. */
  readonly names: readonly string[];
  /** True when the certificate covers the host name. */
  readonly nameMatch: boolean;
}

interface Attempt {
  readonly minVersion?: SecureVersion;
  readonly maxVersion?: SecureVersion;
  readonly ciphers?: string;
}

/** Opens one TLS connection to the checked IP and hands back the socket, or undefined when the server refuses. */
async function connect(ip: string, host: string, attempt: Attempt): Promise<tls.TLSSocket | undefined> {
  return new Promise((resolve) => {
    try {
      const socket = tls.connect({ host: ip, port: HTTPS_PORT, servername: host, rejectUnauthorized: false, timeout: TIMEOUT_MS, ...attempt }, () => resolve(socket));
      socket.on("timeout", () => {
        socket.destroy();
        resolve(undefined);
      });
      socket.on("error", () => resolve(undefined));
    } catch {
      // Node throws right away when this OpenSSL build doesn't have the asked-for protocol or cipher.
      resolve(undefined);
    }
  });
}

async function accepts(ip: string, host: string, version: SecureVersion): Promise<boolean> {
  const socket = await connect(ip, host, { minVersion: version, maxVersion: version, ciphers: ANY_CIPHER });
  socket?.end();
  return Boolean(socket);
}

async function weakCipher(ip: string, host: string): Promise<string | undefined> {
  const socket = await connect(ip, host, { maxVersion: "TLSv1.2", ciphers: WEAK_CIPHERS });
  const name = socket?.getCipher().name;
  socket?.end();
  return name;
}

const nameOf = (part: Readonly<Record<string, string | readonly string[] | undefined>> | undefined): string => {
  const value = part?.CN ?? part?.O ?? "";
  return Array.isArray(value) ? value.join(", ") : String(value);
};

/** Walks from the site's certificate up to the root, stopping at a self-signed one. */
function walkChain(cert: DetailedPeerCertificate): readonly ChainLink[] {
  const links: ChainLink[] = [];
  const seen = new Set<string>();
  const step = (current: DetailedPeerCertificate | undefined): void => {
    if (!current?.fingerprint256 || seen.has(current.fingerprint256) || links.length >= MAX_CHAIN) return;
    seen.add(current.fingerprint256);
    links.push({ subject: nameOf(current.subject), issuer: nameOf(current.issuer), validTo: current.valid_to });
    step(current.issuerCertificate);
  };
  step(cert);
  return links;
}

// Pulls each name from a subjectaltname string. Matches "example.com" in "DNS:example.com, DNS:www.example.com".
// Try it: https://regex101.com/?flavor=javascript&regex=DNS%3A(%5B%5E%2C%5Cs%5D%2B)&testString=DNS%3Aexample.com%2C%20DNS%3Awww.example.com
const DNS_NAME = /DNS:([^,\s]+)/g;

export const certNames = (cert: PeerCertificate): readonly string[] => [...(cert.subjectaltname ?? "").matchAll(DNS_NAME)].map((match) => match[1]);

/** Asks the server about each TLS version, weak ciphers and its certificate chain. Passive: a few normal handshakes. */
export async function probeTls(ip: string, host: string): Promise<TlsProbe | undefined> {
  const main = await connect(ip, host, {});
  if (!main) return undefined;
  const cert = main.getPeerCertificate(true);
  main.end();
  // One handshake at a time: some servers drop handshakes that arrive together, which would read as "Off".
  const versionResults = await TLS_VERSIONS.reduce<Promise<readonly boolean[]>>(async (done, version) => [...(await done), await accepts(ip, host, version)], Promise.resolve([]));
  const weak = await weakCipher(ip, host);
  return {
    versions: TLS_VERSIONS.filter((_, index) => versionResults[index]),
    weakCipher: weak,
    chain: walkChain(cert),
    names: certNames(cert),
    nameMatch: tls.checkServerIdentity(host, cert) === undefined,
  };
}
