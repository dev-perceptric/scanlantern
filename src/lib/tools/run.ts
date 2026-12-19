import { checkTls, type TlsReport } from "../checks/tls";
import { checkHeaders } from "../checks/headers";
import { checkEmail, type EmailReport } from "../checks/email";
import { SSL_ENTRIES } from "../fixes";
import { SEVERITY_RANK, type FindingInput, type Severity } from "../findings";
import { gradeFor, type Grade } from "../grade";
import { resolvePublic } from "../net";
import type { SafeResponse } from "../checks/http";
import { probeTls, type TlsProbe } from "./probe-tls";
import { probeEmail, type EmailProbe } from "./probe-email";
import type { ToolId } from "./catalog";

/** How a row reads at a glance: good, worth a look, a problem, or plain information. */
export type Mark = "pass" | "warn" | "fail" | "info";

export interface ToolRow {
  readonly label: string;
  readonly value: string;
  readonly mark: Mark;
}

export interface ToolIssue {
  readonly severity: Severity;
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly string[];
  /** Copy-paste lines for common servers, like Nginx or Apache. */
  readonly by: Readonly<Record<string, readonly string[]>>;
}

export interface ToolResult {
  readonly tool: ToolId;
  readonly host: string;
  /** Null when we couldn't reach the host at all. */
  readonly grade: Grade | null;
  /** One plain sentence when something stopped the check. */
  readonly note: string | null;
  readonly rows: readonly ToolRow[];
  readonly issues: readonly ToolIssue[];
  readonly checkedAt: string;
}

const SOON_DAYS = 30;
const RESCAN_WORD = "Rescan";

type Draft = Omit<ToolResult, "tool" | "host" | "grade" | "checkedAt">;

const issue = (severity: Severity, title: string, summary: string, steps: readonly string[]): ToolIssue => ({ severity, title, summary, steps, by: {} });

/** Turns a scanner finding into an issue, dropping app-only steps like "Click Rescan". */
const fromFinding = (finding: FindingInput): ToolIssue => ({
  severity: finding.severity,
  title: finding.title,
  summary: finding.summary,
  steps: finding.fix.steps.filter((step) => !step.includes(RESCAN_WORD)),
  by: finding.fix.by ?? {},
});

const fromEntry = (key: string, severity?: Severity): ToolIssue => {
  const entry = SSL_ENTRIES[key];
  return { ...fromFinding({ fingerprint: key, scanner: "ssl", ...entry, severity: severity ?? entry.severity, evidence: "", refs: [] }) };
};

const yesNo = (value: boolean): string => (value ? "Yes" : "No");

const finish = (tool: ToolId, host: string, draft: Draft): ToolResult => {
  const issues = [...draft.issues].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  const reached = draft.rows.length > 0;
  return { tool, host, ...draft, issues, grade: reached ? gradeFor(issues.map((item) => item.severity)) : null, checkedAt: new Date().toISOString() };
};

// ---------- SSL checker ----------

/** Which TLS versions are good to have on and which should be off. */
const VERSION_ROWS: readonly { readonly version: string; readonly label: string; readonly wantOn: boolean; readonly entry?: string }[] = [
  { version: "TLSv1.3", label: "TLS 1.3", wantOn: true },
  { version: "TLSv1.2", label: "TLS 1.2", wantOn: true },
  { version: "TLSv1.1", label: "TLS 1.1", wantOn: false, entry: "TLS1_1" },
  { version: "TLSv1", label: "TLS 1.0", wantOn: false, entry: "TLS1" },
];

const versionMark = (on: boolean, wantOn: boolean): Mark => {
  if (on === wantOn) return "pass";
  return wantOn ? "warn" : "fail";
};

function expiryMark(daysLeft: number | undefined): Mark {
  if (daysLeft === undefined) return "info";
  if (daysLeft < 0) return "fail";
  return daysLeft <= SOON_DAYS ? "warn" : "pass";
}

const expiryText = (report: TlsReport): string =>
  report.validTo && report.daysLeft !== undefined ? `${new Date(report.validTo).toISOString().slice(0, "yyyy-mm-dd".length)} (${report.daysLeft} days)` : "Unknown";

export function sslDraft(report: TlsReport, probe: TlsProbe | undefined): Draft {
  if (!report.ok || !probe) return { note: "We could not connect on port 443. The site may not use HTTPS, or it may be down.", rows: [], issues: [] };
  const versionRows = VERSION_ROWS.map(({ version, label, wantOn }) => {
    const on = probe.versions.some((item) => item === version);
    return { label, value: on ? "On" : "Off", mark: versionMark(on, wantOn) };
  });
  const rows: readonly ToolRow[] = [
    { label: "Covers", value: probe.names.join(", ") || "No names listed", mark: probe.nameMatch ? "pass" : "fail" },
    { label: "Issued by", value: report.issuer ?? "Unknown", mark: "info" },
    { label: "Expires", value: expiryText(report), mark: expiryMark(report.daysLeft) },
    { label: "Trusted by browsers", value: report.trusted ? "Yes" : `No (${report.trustError})`, mark: report.trusted ? "pass" : "fail" },
    { label: "Chain", value: probe.chain.map((link) => link.subject).join(" > ") || "Unknown", mark: "info" },
    { label: "Protocol used", value: report.protocol ?? "Unknown", mark: "info" },
    ...versionRows,
    { label: "Weak ciphers", value: probe.weakCipher ?? "None accepted", mark: probe.weakCipher ? "fail" : "pass" },
  ];
  const oldVersions = VERSION_ROWS.filter((row) => row.entry && probe.versions.some((item) => item === row.version)).map((row) => fromEntry(row.entry ?? ""));
  const weakKey = probe.weakCipher?.includes("RC4") ? "RC4" : "SWEET32";
  const issues = [
    ...report.findings.map(fromFinding),
    ...(probe.nameMatch ? [] : [fromEntry("cert_trust")]),
    ...oldVersions,
    ...(probe.weakCipher ? [fromEntry(weakKey)] : []),
  ];
  return { note: null, rows, issues };
}

const RETRY_WAIT_MS = 1_500;

/** Some servers drop a handshake when several arrive at once, so a failed first try gets one slower second try. */
async function runSsl(host: string, retried = false): Promise<Draft> {
  const [ip] = await resolvePublic(host);
  const report = await checkTls(host);
  const probe = report.ok ? await probeTls(ip, host) : undefined;
  if ((!report.ok || !probe) && !retried) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS));
    return runSsl(host, true);
  }
  return sslDraft(report, probe);
}

// ---------- Email security ----------

export function emailDraft(domain: string, report: EmailReport, probe: EmailProbe): Draft {
  const dmarcPolicy = report.dmarc?.toLowerCase().replaceAll(" ", "").split(";").find((part) => part.startsWith("p="))?.slice("p=".length);
  const rows: readonly ToolRow[] = [
    { label: "Mail servers (MX)", value: probe.mx.map((item) => `${item.host} (${item.priority})`).join(", ") || "None", mark: probe.mx.length ? "pass" : "info" },
    { label: "SPF", value: report.spf.join(" | ") || "Missing", mark: report.findings.some((item) => item.fingerprint.startsWith("email:spf")) ? "fail" : "pass" },
    { label: "DMARC", value: report.dmarc ?? "Missing", mark: report.findings.some((item) => item.fingerprint.startsWith("email:dmarc")) ? "fail" : "pass" },
    { label: "DMARC policy", value: dmarcPolicy ?? "None", mark: dmarcPolicy === "reject" || dmarcPolicy === "quarantine" ? "pass" : "warn" },
    { label: "DKIM", value: probe.dkim.length ? `Found: ${probe.dkim.join(", ")}` : "Not found on common selectors", mark: probe.dkim.length ? "pass" : "warn" },
    { label: "MTA-STS", value: probe.mtaSts.record ? `Mode: ${probe.mtaSts.mode ?? "policy file not found"}` : "Missing", mark: probe.mtaSts.mode === "enforce" ? "pass" : "info" },
    { label: "TLS reporting", value: probe.tlsRpt ?? "Missing", mark: probe.tlsRpt ? "pass" : "info" },
  ];
  const dkimIssue = probe.mx.length && !probe.dkim.length
    ? [issue("low", "No DKIM key found", "DKIM signs your mail so providers can tell it really came from you. We checked the selectors most mail services use. If yours uses its own selector, this may be a false alarm.", [
      "Turn on DKIM in your mail service (Google Workspace, Microsoft 365, or your email sender).",
      `Add the TXT or CNAME record it gives you under <selector>._domainkey.${domain}.`,
    ])]
    : [];
  const stsIssue = probe.mx.length && probe.mtaSts.mode !== "enforce"
    ? [issue("info", "MTA-STS isn't enforced", "MTA-STS tells other mail servers to only deliver to you over a checked, encrypted connection.", [
      `Add a TXT record at _mta-sts.${domain}: v=STSv1; id=20260101`,
      `Serve a policy at https://mta-sts.${domain}/.well-known/mta-sts.txt with mode: testing, then switch to mode: enforce.`,
    ])]
    : [];
  return { note: probe.mx.length ? null : `${domain} has no mail servers. SPF and DMARC still stop others from faking mail from it.`, rows, issues: [...report.findings.map(fromFinding), ...dkimIssue, ...stsIssue] };
}

async function runEmail(domain: string): Promise<Draft> {
  const [report, probe] = await Promise.all([checkEmail(domain), probeEmail(domain)]);
  return emailDraft(domain, report, probe);
}

// ---------- Security headers ----------

/** Headers shown in the table, in order. The first six are graded by the main header check. */
const SHOWN_HEADERS: readonly { readonly name: string; readonly label: string; readonly wantSet: boolean }[] = [
  { name: "strict-transport-security", label: "Strict-Transport-Security", wantSet: true },
  { name: "content-security-policy", label: "Content-Security-Policy", wantSet: true },
  { name: "x-content-type-options", label: "X-Content-Type-Options", wantSet: true },
  { name: "x-frame-options", label: "X-Frame-Options", wantSet: true },
  { name: "referrer-policy", label: "Referrer-Policy", wantSet: true },
  { name: "permissions-policy", label: "Permissions-Policy", wantSet: true },
  { name: "server", label: "Server", wantSet: false },
  { name: "x-powered-by", label: "X-Powered-By", wantSet: false },
];

const headerValue = (res: SafeResponse, name: string): string => {
  const value = res.headers[name];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
};

function headerMark(value: string, wantSet: boolean): Mark {
  if (wantSet) return value ? "pass" : "fail";
  return value ? "warn" : "pass";
}

const EXTRA_ISSUES: Readonly<Record<string, ToolIssue>> = {
  "referrer-policy": issue("info", "No Referrer-Policy header", "Without it, browsers may send the full address of your pages, including private paths, to other sites.", ["Add the header: Referrer-Policy: strict-origin-when-cross-origin"]),
  "permissions-policy": issue("info", "No Permissions-Policy header", "This header lets you turn off browser features your site doesn't use, like the camera or location.", ["Add a header such as: Permissions-Policy: camera=(), microphone=(), geolocation=()"]),
};

export function headersDraft(host: string, findings: readonly FindingInput[], httpsOk: boolean, response: SafeResponse | undefined): Draft {
  if (!response) return { note: `We could not connect to https://${host} or http://${host}.`, rows: [], issues: [] };
  const rows: readonly ToolRow[] = [
    { label: "HTTPS works", value: yesNo(httpsOk), mark: httpsOk ? "pass" : "fail" },
    { label: "HTTP moves to HTTPS", value: yesNo(!findings.some((item) => item.fingerprint === "headers:no_redirect") && httpsOk), mark: findings.some((item) => item.fingerprint === "headers:no_redirect") ? "fail" : "pass" },
    { label: "Page checked", value: response.url, mark: "info" },
    ...SHOWN_HEADERS.map(({ name, label, wantSet }) => {
      const value = headerValue(response, name);
      const frameRule = name === "x-frame-options" && !value && headerValue(response, "content-security-policy").includes("frame-ancestors");
      return { label, value: value || (frameRule ? "Covered by CSP frame-ancestors" : "Missing"), mark: frameRule ? "pass" : headerMark(value, wantSet) };
    }),
  ];
  const extras = Object.entries(EXTRA_ISSUES).filter(([name]) => !headerValue(response, name)).map(([, item]) => item);
  return { note: httpsOk ? null : `https://${host} didn't answer, so we checked the plain HTTP page.`, rows, issues: [...findings.map(fromFinding), ...extras] };
}

async function runHeaders(host: string): Promise<Draft> {
  await resolvePublic(host);
  const report = await checkHeaders(host);
  return headersDraft(host, report.findings, report.httpsOk, report.response);
}

const RUNNERS: Readonly<Record<ToolId, (host: string) => Promise<Draft>>> = {
  "ssl-checker": (host) => runSsl(host),
  "email-security": runEmail,
  "security-headers": runHeaders,
};

/** Runs one free tool. Passive: TLS handshakes, DNS lookups and normal page loads. Throws HostError for private hosts. */
export async function runTool(tool: ToolId, host: string): Promise<ToolResult> {
  return finish(tool, host, await RUNNERS[tool](host));
}

