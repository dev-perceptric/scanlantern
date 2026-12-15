import { HEADER_ENTRIES } from "../fixes";
import type { FindingInput } from "../findings";
import { safeGet, type SafeResponse } from "./http";

type HeaderKey = keyof typeof HEADER_ENTRIES;

export interface HeadersReport {
  readonly httpsOk: boolean;
  readonly httpOk: boolean;
  readonly finalUrl: string | undefined;
  readonly response: SafeResponse | undefined;
  readonly findings: readonly FindingInput[];
}

const HTTPS_PREFIX = "https://";

function finding(key: HeaderKey, evidence: string): FindingInput {
  const entry = HEADER_ENTRIES[key];
  return {
    fingerprint: `headers:${key}`,
    scanner: "headers",
    severity: entry.severity,
    title: entry.title,
    summary: entry.summary,
    fix: entry.fix,
    evidence,
    refs: "refs" in entry ? entry.refs : [],
  };
}

async function tryGet(url: string): Promise<SafeResponse | undefined> {
  try {
    return await safeGet(url);
  } catch {
    return undefined;
  }
}

const header = (res: SafeResponse, name: string): string => {
  const value = res.headers[name];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
};

const hasDigit = (text: string): boolean => [...text].some((char) => char >= "0" && char <= "9");

/** Each rule looks at the HTTPS response and returns evidence when the problem is present. */
const HEADER_RULES: readonly { readonly key: HeaderKey; readonly evidence: (res: SafeResponse) => string | undefined }[] = [
  { key: "hsts", evidence: (res) => (header(res, "strict-transport-security") ? undefined : `No Strict-Transport-Security header on ${res.url}`) },
  { key: "csp", evidence: (res) => (header(res, "content-security-policy") ? undefined : `No Content-Security-Policy header on ${res.url}`) },
  { key: "nosniff", evidence: (res) => (header(res, "x-content-type-options").toLowerCase() === "nosniff" ? undefined : `X-Content-Type-Options is "${header(res, "x-content-type-options")}" on ${res.url}`) },
  {
    key: "framing",
    evidence: (res) =>
      header(res, "x-frame-options") || header(res, "content-security-policy").includes("frame-ancestors")
        ? undefined
        : `No X-Frame-Options header and no frame-ancestors rule on ${res.url}`,
  },
  { key: "server_version", evidence: (res) => (hasDigit(header(res, "server")) ? `Server: ${header(res, "server")}` : undefined) },
  { key: "powered_by", evidence: (res) => (header(res, "x-powered-by") ? `X-Powered-By: ${header(res, "x-powered-by")}` : undefined) },
];

/** Checks HTTPS setup and security headers on the site's home page. Passive: one or two normal page loads. */
export async function checkHeaders(host: string): Promise<HeadersReport> {
  const [secure, plain] = await Promise.all([tryGet(`https://${host}/`), tryGet(`http://${host}/`)]);
  if (!secure) {
    const findings = plain ? [finding("no_https", `https://${host}/ did not answer, but http://${host}/ did.`)] : [];
    return { httpsOk: false, httpOk: Boolean(plain), finalUrl: plain?.url, response: plain, findings };
  }
  const redirectFinding =
    plain && !plain.url.startsWith(HTTPS_PREFIX) ? [finding("no_redirect", `http://${host}/ ended at ${plain.url} without moving to HTTPS.`)] : [];
  const headerFindings = HEADER_RULES.flatMap(({ key, evidence }) => {
    const proof = evidence(secure);
    return proof ? [finding(key, proof)] : [];
  });
  return { httpsOk: true, httpOk: Boolean(plain), finalUrl: secure.url, response: secure, findings: [...redirectFinding, ...headerFindings] };
}
