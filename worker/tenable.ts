// Talks to a customer's Nessus or Tenable Vulnerability Management account. Both use the same /scans API and API keys.
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isPublicIp } from "../src/lib/net";
import { MAX_NESSUS_BYTES } from "../src/lib/nessus";

const REQUEST_TIMEOUT_MS = 60_000;
const EXPORT_WAIT_MS = 900_000; // 15 minutes
const EXPORT_POLL_MS = 5000;
const MAX_JSON_BYTES = 5_242_880; // 5 MB
const MAX_SCANS = 500;
const MS_PER_SECOND = 1000;
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

export interface NessusAccount {
  readonly baseUrl: string;
  readonly accessKey: string;
  readonly secretKey: string;
  readonly allowSelfSigned: boolean;
}

export interface RemoteScan {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly modifiedAt: Date | null;
}

/** A problem with the account, in words the customer can act on. */
export class TenableError extends Error {}

interface Answer {
  readonly status: number;
  readonly body: string;
}

const STATUS_HELP: Readonly<Record<string, string>> = {
  [HTTP_UNAUTHORIZED]: "Nessus didn't accept these API keys. Make new keys and connect again.",
  [HTTP_FORBIDDEN]: "Nessus refused the request. The user behind these keys needs access to the scans. Nessus Professional and Essentials block most API use, so upload a .nessus file instead.",
  [HTTP_NOT_FOUND]: "Nessus answered, but not with its scan API. Check the address.",
};

/** Looks up the host once and checks every address is public, then connects to that address. This stops DNS tricks. */
async function publicAddress(hostname: string): Promise<string> {
  const addresses = await lookup(hostname, { all: true }).catch((): readonly { readonly address: string }[] => []);
  if (!addresses.length) throw new TenableError(`We couldn't find ${hostname}. Check the address.`);
  if (addresses.some((entry) => !isPublicIp(entry.address))) throw new TenableError(`${hostname} points to a private address. Nessus must be reachable from the internet. If it isn't, upload a .nessus file instead.`);
  return addresses[0].address;
}

async function call(account: NessusAccount, method: "GET" | "POST", path: string, maxBytes: number, body?: unknown): Promise<Answer> {
  const url = new URL(path, account.baseUrl);
  const address = await publicAddress(url.hostname);
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise<Answer>((resolve, reject) => {
    const req = request(
      {
        host: address,
        servername: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        timeout: REQUEST_TIMEOUT_MS,
        rejectUnauthorized: !account.allowSelfSigned,
        headers: {
          host: url.host,
          accept: "application/json, application/xml",
          "x-apikeys": `accessKey=${account.accessKey}; secretKey=${account.secretKey}`,
          ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        const size = { bytes: 0 };
        res.on("data", (chunk: Buffer) => {
          size.bytes += chunk.length;
          if (size.bytes > maxBytes) {
            req.destroy(new TenableError("Nessus sent more data than we accept. Split the scan into smaller ones."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new TenableError("Nessus took too long to answer.")));
    req.on("error", (error: Error & { readonly code?: string }) => reject(error instanceof TenableError ? error : new TenableError(connectHelp(error))));
    req.end(payload);
  });
}

function connectHelp(error: Error & { readonly code?: string }): string {
  const code = error.code ?? "";
  if (code.includes("CERT") || code.includes("SELF_SIGNED")) return "Nessus uses a certificate we can't check. If it's the self-signed one Nessus makes, tick \"Nessus uses its own certificate\".";
  return `We couldn't connect to Nessus (${code || error.message}). Check the address and that it's open to the internet.`;
}

async function json(account: NessusAccount, method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const answer = await call(account, method, path, MAX_JSON_BYTES, body);
  if (answer.status !== HTTP_OK) throw new TenableError(STATUS_HELP[String(answer.status)] ?? `Nessus answered with error ${answer.status}.`);
  try {
    return JSON.parse(answer.body) as unknown; // checked by the callers
  } catch {
    throw new TenableError("Nessus didn't answer with data we understand. Check the address.");
  }
}

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const field = (value: unknown, name: string): unknown => (isFields(value) ? value[name] : undefined);

function toScan(value: unknown): RemoteScan | undefined {
  const id = field(value, "id");
  if (typeof id !== "number" && typeof id !== "string") return undefined;
  const modified = Number(field(value, "last_modification_date"));
  return {
    id: String(id),
    name: String(field(value, "name") ?? "Untitled scan"),
    status: String(field(value, "status") ?? ""),
    modifiedAt: Number.isFinite(modified) && modified > 0 ? new Date(modified * MS_PER_SECOND) : null,
  };
}

/** Every scan the keys can see. Nessus answers "scans": null when there are none. */
export async function listScans(account: NessusAccount): Promise<readonly RemoteScan[]> {
  const answer = await json(account, "GET", "/scans");
  const scans = field(answer, "scans");
  return (Array.isArray(scans) ? scans : []).flatMap((scan) => toScan(scan) ?? []).slice(0, MAX_SCANS);
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until Nessus has the export file ready, checking every few seconds. */
async function waitForExport(account: NessusAccount, base: string, deadline: number): Promise<void> {
  const status = field(await json(account, "GET", `${base}/status`), "status");
  if (status === "ready") return;
  if (status === "error") throw new TenableError("Nessus couldn't export this scan.");
  if (Date.now() > deadline) throw new TenableError("Nessus took too long to export this scan.");
  await wait(EXPORT_POLL_MS);
  return waitForExport(account, base, deadline);
}

/** Exports a scan's latest results as a .nessus file. */
export async function exportScan(account: NessusAccount, scanId: string): Promise<string> {
  const id = encodeURIComponent(scanId);
  const file = field(await json(account, "POST", `/scans/${id}/export`, { format: "nessus" }), "file");
  if (typeof file !== "number" && typeof file !== "string") throw new TenableError("Nessus didn't start the export.");
  const base = `/scans/${id}/export/${encodeURIComponent(String(file))}`;
  await waitForExport(account, base, Date.now() + EXPORT_WAIT_MS);
  const answer = await call(account, "GET", `${base}/download`, MAX_NESSUS_BYTES);
  if (answer.status !== HTTP_OK) throw new TenableError(STATUS_HELP[String(answer.status)] ?? `Nessus answered with error ${answer.status}.`);
  return answer.body;
}
