import tls from "node:tls";
import { resolvePublic } from "../net";
import { SSL_ENTRIES } from "../fixes";
import type { FindingInput, Severity } from "../findings";

const HTTPS_PORT = 443;
const TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const URGENT_DAYS = 14;
const SOON_DAYS = 30;

export interface TlsReport {
  readonly ok: boolean;
  readonly protocol: string | undefined;
  readonly issuer: string | undefined;
  readonly validTo: string | undefined;
  readonly daysLeft: number | undefined;
  readonly trusted: boolean;
  readonly trustError: string | undefined;
  readonly findings: readonly FindingInput[];
}

const EMPTY: TlsReport = { ok: false, protocol: undefined, issuer: undefined, validTo: undefined, daysLeft: undefined, trusted: false, trustError: undefined, findings: [] };

function entryFinding(key: string, severity: Severity, evidence: string): FindingInput {
  const entry = SSL_ENTRIES[key];
  return { fingerprint: `ssl:${key}`, scanner: "ssl", severity, title: entry.title, summary: entry.summary, fix: entry.fix, evidence, refs: entry.refs ?? [] };
}

function expirySeverity(daysLeft: number): Severity | undefined {
  if (daysLeft < 0) return "critical";
  if (daysLeft <= URGENT_DAYS) return "high";
  return daysLeft <= SOON_DAYS ? "medium" : undefined;
}

async function handshake(ip: string, host: string): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: ip, port: HTTPS_PORT, servername: host, rejectUnauthorized: false, timeout: TIMEOUT_MS }, () => resolve(socket));
    socket.on("timeout", () => socket.destroy(new Error("timed out")));
    socket.on("error", reject);
  });
}

/** Looks at the certificate on port 443: who issued it, when it expires, and whether browsers trust it. */
export async function checkTls(host: string): Promise<TlsReport> {
  let socket: tls.TLSSocket;
  try {
    const [ip] = await resolvePublic(host);
    socket = await handshake(ip, host);
  } catch {
    return EMPTY;
  }
  const cert = socket.getPeerCertificate();
  const protocol = socket.getProtocol() ?? undefined;
  const trusted = socket.authorized;
  const trustError = trusted ? undefined : String(socket.authorizationError ?? "unknown");
  socket.end();
  const validTo = cert.valid_to || undefined;
  const daysLeft = validTo ? Math.floor((Date.parse(validTo) - Date.now()) / DAY_MS) : undefined;
  const expiry = daysLeft === undefined ? undefined : expirySeverity(daysLeft);
  const findings = [
    ...(expiry ? [entryFinding("cert_expirationStatus", expiry, `Certificate expires ${validTo} (${daysLeft} days).`)] : []),
    ...(trusted ? [] : [entryFinding("cert_chain_of_trust", "high", `Browser trust check failed: ${trustError}`)]),
  ];
  const issuer = cert.issuer ? [cert.issuer.O, cert.issuer.CN].filter(Boolean).join(" / ") : undefined;
  return { ok: true, protocol, issuer, validTo, daysLeft, trusted, trustError, findings };
}
