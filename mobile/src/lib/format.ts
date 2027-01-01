// Words and labels. Pure functions, so they are easy to test.
import { SEVERITIES, type FindingStatus, type Scan, type Severity, type Workspace } from "./types";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MONTH_DAYS = 30;

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

export const SEVERITY_LABEL: Readonly<Record<Severity, string>> = { critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info" };
export const STATUS_LABEL: Readonly<Record<FindingStatus, string>> = { open: "Open", accepted: "Accepted", false_positive: "False positive", fixed: "Fixed" };
export const ROLE_LABEL: Readonly<Record<Workspace["role"], string>> = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" };

const STEP_LABEL: Readonly<Record<string, string>> = {
  subdomains: "Subdomain search",
  email: "Email security",
  headers: "Website settings",
  zap: "Website crawl",
  ports: "Port scan",
  ssl: "SSL/TLS scan",
  nuclei: "Known-flaw scan",
  openvas: "Network scan",
  attack: "Website attack scan",
  api: "API scan",
  agent: "Internal network scan",
  nessus: "Nessus import",
};
/** A scan step's name. New steps the app doesn't know yet show their own name. */
export const stepLabel = (scanner: string): string => STEP_LABEL[scanner] ?? scanner;
export const KNOWN_STEPS: readonly string[] = Object.keys(STEP_LABEL);

const SCHEDULE_LABEL: Readonly<Record<string, string>> = { off: "Off", once: "Once", daily: "Every day", weekly: "Every week", monthly: "Every month", quarterly: "Every 3 months" };
export const scheduleLabel = (schedule: string): string => SCHEDULE_LABEL[schedule] ?? schedule;

export function timeAgo(iso: string | null, now: number = Date.now()): string {
  if (!iso) return "Never";
  const then = Date.parse(iso);
  const age = now - then;
  if (age < MINUTE_MS) return "Just now";
  if (age < HOUR_MS) return `${plural(Math.floor(age / MINUTE_MS), "minute")} ago`;
  if (age < DAY_MS) return `${plural(Math.floor(age / HOUR_MS), "hour")} ago`;
  if (age < MONTH_DAYS * DAY_MS) return `${plural(Math.floor(age / DAY_MS), "day")} ago`;
  return new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const clockTime = (ms: number): string => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** The worst open problems in a few words. Info notes don't count as problems. */
export function worstLine({ score, open_findings: open }: Pick<Workspace, "score" | "open_findings">): string {
  const worst = SEVERITIES.find((severity) => severity !== "info" && open[severity] > 0);
  if (worst) return `${open[worst]} ${worst}`;
  return score === null ? "Not scanned yet" : "No open problems";
}

export function changeText(change: number | null): string | null {
  if (change === null) return null;
  if (change === 0) return "Same as last month";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} from last month`;
}

/** When a scan began, or was asked for if it is still waiting. */
export const scanWhen = ({ status, created_at: at }: Pick<Scan, "status" | "created_at">, now?: number): string => `${status === "queued" ? "requested" : "started"} ${timeAgo(at, now).toLowerCase()}`;

/** The part of a fix step worth copying: "Or allow only your IP: sudo ufw …" copies only the command. */
export const commandIn = (step: string): string => step.replace(/^Or [^:]*: /, "");

export const scanActive = (scan: Pick<Scan, "status">): boolean => scan.status === "queued" || scan.status === "running";

export function scanProgress({ status, steps }: Pick<Scan, "status" | "steps">): string {
  if (status === "queued") return "Waiting to start";
  if (status === "done") return "Finished";
  if (status === "failed") return "Failed";
  if (status === "canceled") return "Stopped";
  const finished = steps.filter((step) => step.status !== "pending" && step.status !== "running").length;
  return steps.length ? `Running, ${finished} of ${steps.length} done` : "Running";
}
