// What the server sends (/api/mobile/v1). tests/contract.test.ts compares these samples' shapes with real answers.
export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const STATUSES = ["open", "accepted", "false_positive", "fixed"] as const;
export type FindingStatus = (typeof STATUSES)[number];

export type SeverityCounts = Readonly<Record<Severity, number>>;

export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly role: "owner" | "admin" | "member" | "viewer";
  readonly can_edit: boolean;
  readonly parent_id: string | null;
  readonly parent_name: string | null;
  readonly suspended: boolean;
  readonly suspended_reason: string | null;
  /** 0 to 100, or null until a scan has finished. */
  readonly score: number | null;
  readonly band: string | null;
  readonly open_findings: SeverityCounts;
  readonly last_scan_at: string | null;
}

export interface Me {
  readonly user: { readonly email: string; readonly name: string };
  readonly workspaces: readonly Workspace[];
}

export interface Finding {
  readonly id: string;
  readonly target_id: string;
  readonly host: string;
  readonly severity: Severity;
  readonly status: FindingStatus;
  readonly title: string;
  readonly summary: string;
  readonly fix: { readonly steps: readonly string[]; readonly by?: Readonly<Record<string, readonly string[]>> };
  readonly evidence: string;
  readonly references: readonly string[];
  readonly cves: readonly string[];
  readonly known_exploited: boolean;
  readonly scanner: string;
  readonly reopened: boolean;
  readonly first_seen_at: string;
  readonly last_seen_at: string;
  readonly fixed_at: string | null;
  readonly url: string;
}

export interface FindingEvent {
  readonly kind: string;
  readonly from: FindingStatus | null;
  readonly to: FindingStatus | null;
  readonly note: string | null;
  readonly who: string | null;
  readonly at: string;
}

export interface FindingDetail extends Finding {
  /** False when a normal scan can't check the fix, so the button goes to the web. */
  readonly can_rescan: boolean;
  readonly history: readonly FindingEvent[];
}

export interface ScanStep {
  readonly scanner: string;
  readonly status: "pending" | "running" | "done" | "failed" | "skipped";
  readonly found: number | null;
  readonly note: string | null;
}

export interface Scan {
  readonly id: string;
  readonly target_id: string;
  readonly host: string;
  readonly status: "queued" | "running" | "done" | "failed" | "canceled";
  readonly trigger: string;
  readonly steps: readonly ScanStep[];
  readonly error: string | null;
  readonly created_at: string;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly url: string;
}

export interface Target {
  readonly id: string;
  readonly host: string;
  readonly verified: boolean;
  readonly grade: "A" | "B" | "C" | "D" | "F" | null;
  readonly open_findings: SeverityCounts;
  readonly tags: readonly string[];
  readonly schedule: string;
  readonly next_scan_at: string | null;
  readonly last_scan_at: string | null;
  readonly url: string;
}

export interface Home {
  readonly workspace: Workspace;
  readonly change_30d: number | null;
  readonly top_findings: readonly Finding[];
  readonly latest_scan: Scan | null;
  readonly target_count: number;
}

export interface Page<T> {
  readonly data: readonly T[];
  readonly next_offset: number | null;
}

export interface One<T> {
  readonly data: T;
}

export interface LoginReply {
  readonly token: string;
  readonly needs_code: boolean;
}
