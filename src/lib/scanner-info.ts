// Facts about our scanner that site owners need to allowlist or block it.
// The web page, the JSON list and the scanners all read from here.

const DEFAULT_IP = "149.56.19.140";

export const SCAN_USER_AGENT = "ScanLantern/1.0 (+https://scanlantern.com/scanner)";
export const ALERT_USER_AGENT = "ScanLantern-Alerts/1.0";
export const ABUSE_EMAIL = "abuse@scanlantern.com";

export type ScannerAgent = { readonly name: string; readonly value: string; readonly use: string };

export const SCANNER_AGENTS: readonly ScannerAgent[] = [
  { name: "Scans", value: SCAN_USER_AGENT, use: "Web checks, header checks, crawls and attack tests." },
  { name: "Alerts", value: ALERT_USER_AGENT, use: "Webhook, Slack and Teams alerts our customers set up." },
];

// SCANNER_IPS is a comma list. It falls back to this server's IP, then the default.
export function scannerIps(): readonly string[] {
  const raw = process.env.SCANNER_IPS || process.env.SERVER_IP || DEFAULT_IP;
  return raw.split(",").map((ip) => ip.trim()).filter((ip) => ip.length > 0);
}
