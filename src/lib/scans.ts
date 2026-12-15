import { sql } from "./db";
import { SCANNERS, SCANNER_LABEL } from "./findings";

export type ScanTrigger = "manual" | "schedule" | "verify" | "rescan";

/** Every step of a scan, in the order the worker runs them. The subdomain search finds names and makes no findings. */
export const STEP_NAMES = ["subdomains", ...SCANNERS] as const;
export type StepName = (typeof STEP_NAMES)[number];

export const STEP_LABEL: Readonly<Record<StepName, string>> = { subdomains: "Subdomain search", ...SCANNER_LABEL };

export interface ScanStep {
  readonly scanner: string;
  readonly status: "pending" | "running" | "done" | "failed" | "skipped";
  readonly found?: number;
  readonly note?: string;
}

/** Puts a scan in the queue. If the target already has one queued or running, returns that one instead. */
export async function queueScan(workspaceId: string, targetId: string, userId: string | null, trigger: ScanTrigger): Promise<string> {
  const [created] = await sql`
    insert into scans (workspace_id, target_id, requested_by, trigger)
    values (${workspaceId}, ${targetId}, ${userId}, ${trigger})
    on conflict (target_id) where status in ('queued','running') do nothing
    returning id`;
  if (created) return String(created.id);
  const [active] = await sql`select id from scans where target_id = ${targetId} and status in ('queued','running')`;
  return String(active.id);
}
