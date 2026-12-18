import { createWriteStream } from "node:fs";
import http from "node:http";
import https from "node:https";
import { pipeline } from "node:stream/promises";
import { resolvePublic } from "../net";
import { SCAN_USER_AGENT } from "../scanner-info";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 65_536;
const MAX_REDIRECTS = 5;
const FILE_MODE = 0o600;
const HTTPS_PROTOCOL = "https:";
const HTTP_PROTOCOL = "http:";
const UA = SCAN_USER_AGENT;

export interface SafeResponse {
  readonly url: string;
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
  /** The raw body, for files. */
  readonly bytes: Buffer<ArrayBuffer>;
  /** True when the body was longer than maxBytes and was cut off. */
  readonly truncated: boolean;
  readonly redirects: readonly string[];
  readonly tlsAuthorized?: boolean;
  readonly tlsError?: string;
}

const REDIRECT_CODES: ReadonlySet<string> = new Set(["301", "302", "303", "307", "308"]);

/**
 * One request, sent to an IP we resolved and checked ourselves. Connecting to the checked IP
 * (instead of letting the library resolve the name again) is what stops a DNS answer from
 * switching to a private address between our check and the connection.
 */
async function once(url: URL, timeoutMs: number, maxBytes: number): Promise<Omit<SafeResponse, "redirects">> {
  const [ip] = await resolvePublic(url.hostname);
  const isHttps = url.protocol === HTTPS_PROTOCOL;
  const mod = isHttps ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      {
        host: ip,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        servername: isHttps ? url.hostname : undefined,
        rejectUnauthorized: false,
        timeout: timeoutMs,
        headers: { host: url.host, "user-agent": UA, accept: "text/html,*/*" },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= maxBytes) chunks.push(chunk);
          else res.destroy();
        });
        const bytes = (): Buffer<ArrayBuffer> => Buffer.concat(chunks);
        const socket = res.socket as import("node:tls").TLSSocket; // only read when isHttps, where it is a TLSSocket
        const finish = (): void =>
          resolve({
            url: url.toString(),
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: bytes().toString("utf8"),
            bytes: bytes(),
            truncated: size > maxBytes,
            tlsAuthorized: isHttps ? socket.authorized : undefined,
            tlsError: isHttps && !socket.authorized ? String(socket.authorizationError ?? "") : undefined,
          });
        res.on("end", finish);
        res.on("close", finish);
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end();
  });
}

async function follow(url: URL, left: number, redirects: readonly string[], timeoutMs: number, maxBytes: number): Promise<SafeResponse> {
  if (url.protocol !== HTTP_PROTOCOL && url.protocol !== HTTPS_PROTOCOL) throw new Error("unsupported protocol");
  const res = await once(url, timeoutMs, maxBytes);
  const location = res.headers.location;
  if (!REDIRECT_CODES.has(String(res.status)) || typeof location !== "string") return { ...res, redirects };
  if (!left) throw new Error("too many redirects");
  return follow(new URL(location, url), left - 1, [...redirects, url.toString()], timeoutMs, maxBytes);
}

/** GET a URL, following up to 5 redirects, never touching private addresses. */
export async function safeGet(start: string, opts: { readonly timeoutMs?: number; readonly maxBytes?: number } = {}): Promise<SafeResponse> {
  return follow(new URL(start), MAX_REDIRECTS, [], opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, opts.maxBytes ?? DEFAULT_MAX_BYTES);
}

export interface SafeDownload {
  readonly url: string;
  readonly status: number;
  readonly size: number;
  /** True when the file was longer than maxBytes and the download stopped. */
  readonly truncated: boolean;
}

interface DownloadStep extends SafeDownload {
  readonly location: string | null;
}

/** One download hop to a checked public IP, written straight to `path`. Redirects come back unread. */
async function downloadOnce(url: URL, path: string, timeoutMs: number, maxBytes: number): Promise<DownloadStep> {
  if (url.protocol !== HTTPS_PROTOCOL && url.protocol !== HTTP_PROTOCOL) throw new Error("only http and https links work");
  const [ip] = await resolvePublic(url.hostname);
  const isHttps = url.protocol === HTTPS_PROTOCOL;
  const mod = isHttps ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      {
        host: ip,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        servername: isHttps ? url.hostname : undefined,
        rejectUnauthorized: false,
        timeout: timeoutMs,
        headers: { host: url.host, "user-agent": UA, accept: "*/*" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = REDIRECT_CODES.has(String(status)) ? (res.headers.location ?? null) : null;
        if (location) {
          res.resume();
          resolve({ url: url.toString(), status, size: 0, truncated: false, location });
          return;
        }
        const counted = { size: 0, truncated: false };
        res.on("data", (chunk: Buffer) => {
          counted.size += chunk.length;
          if (counted.size > maxBytes && !counted.truncated) {
            counted.truncated = true;
            res.destroy();
          }
        });
        const save = async (): Promise<void> => {
          try {
            await pipeline(res, createWriteStream(path, { mode: FILE_MODE }));
            resolve({ url: url.toString(), status, size: counted.size, truncated: false, location: null });
          } catch (error) {
            if (counted.truncated) resolve({ url: url.toString(), status, size: counted.size, truncated: true, location: null });
            else reject(error);
          }
        };
        void save();
      },
    );
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end();
  });
}

async function followDownload(url: URL, path: string, left: number, timeoutMs: number, maxBytes: number): Promise<SafeDownload> {
  const step = await downloadOnce(url, path, timeoutMs, maxBytes);
  if (!step.location) return { url: step.url, status: step.status, size: step.size, truncated: step.truncated };
  if (left <= 0) throw new Error("too many redirects");
  return followDownload(new URL(step.location, url), path, left - 1, timeoutMs, maxBytes);
}

/** Like safeGet, but streams the body to a file on disk. For big files. */
export async function safeDownload(start: string, path: string, opts: { readonly timeoutMs: number; readonly maxBytes: number }): Promise<SafeDownload> {
  return followDownload(new URL(start), path, MAX_REDIRECTS, opts.timeoutMs, opts.maxBytes);
}
