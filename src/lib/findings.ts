export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const STATUSES = ["open", "accepted", "false_positive", "fixed"] as const;
export type FindingStatus = (typeof STATUSES)[number];

export interface Fix {
  readonly steps: readonly string[];
  readonly by?: Readonly<Record<string, readonly string[]>>;
}

/** A problem found by a check, before it is saved. */
export interface FindingInput {
  readonly fingerprint: string;
  readonly scanner: Scanner;
  readonly severity: Severity;
  readonly title: string;
  readonly summary: string;
  readonly fix: Fix;
  readonly evidence: string;
  readonly refs: readonly string[];
  /** The scanner's CVSS base score (0 to 10) and vector, when it gives one. */
  readonly cvss?: { readonly score: number; readonly vector: string };
  /** CVE ids the scanner names. More are picked up from the title and links when the finding is saved. */
  readonly cves?: readonly string[];
}

const MAX_CVSS = 10;

/** A CVSS score the database accepts, or undefined. */
export const cvssScore = (value: unknown): number | undefined => {
  const score = Number(value);
  return Number.isFinite(score) && score > 0 && score <= MAX_CVSS ? score : undefined;
};

/** Higher is worse. Derived from SEVERITIES order so the two can't drift apart. */
export const SEVERITY_RANK: Readonly<Record<Severity, number>> = Object.fromEntries(
  SEVERITIES.map((severity, index) => [severity, SEVERITIES.length - 1 - index]),
) as Record<Severity, number>; // fromEntries loses the key type; every Severity is mapped above

export const SEVERITY_LABEL: Readonly<Record<Severity, string>> = {
  critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info",
};

export const STATUS_LABEL: Readonly<Record<FindingStatus, string>> = {
  open: "Open", accepted: "Accepted", false_positive: "False positive", fixed: "Fixed",
};

export const SCANNERS = ["email", "headers", "zap", "ports", "ssl", "nuclei", "openvas", "attack", "api", "agent", "nessus"] as const;
export type Scanner = (typeof SCANNERS)[number];

export const SCANNER_LABEL: Readonly<Record<Scanner, string>> = {
  email: "Email security",
  headers: "Website settings",
  zap: "Website crawl (ZAP)",
  ports: "Port scan",
  ssl: "SSL/TLS scan",
  nuclei: "Known-flaw scan",
  openvas: "Network vulnerability scan (OpenVAS)",
  attack: "Website attack scan (ZAP)",
  api: "API scan (ZAP)",
  agent: "Internal network scan (agent)",
  nessus: "Nessus import",
};

export const isSeverity = (value: string): value is Severity => (SEVERITIES as readonly string[]).includes(value);
export const isStatus = (value: string): value is FindingStatus => (STATUSES as readonly string[]).includes(value);
