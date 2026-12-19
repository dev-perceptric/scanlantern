// Saving a finished scan: findings, fixes, alerts and the final status. Used by the worker and by the agent API.
import { sql } from "./db";
import { notify, targetEvent } from "./alerts";
import { appUrl } from "./email";
import type { AlertItem } from "./alert-types";
import { SEVERITIES, cvssScore, type FindingInput, type Severity } from "./findings";
import { applyRules, cvesIn } from "./risk";
import { queueScanTickets } from "./tickets";
import { PORT_DEPTH_LABEL } from "./plans";
import type { ScanStep } from "./scans";

/** The scan being saved. */
export interface ScanRef {
  readonly id: string;
  readonly workspaceId: string;
  readonly targetId: string;
  readonly host: string;
}

interface Saved {
  readonly id: string;
  readonly severity: string;
  readonly title: string;
  readonly isNew: boolean;
  readonly reopened: boolean;
}

/** Saves findings. New ones are added, fixed ones that came back are reopened, and accepted ones stay accepted. Rules run after, in saveResults. */
export async function saveFindings(scan: ScanRef, findings: readonly FindingInput[]): Promise<readonly Saved[]> {
  return Promise.all(
    findings.map(async (finding) => {
      const cves = cvesIn(...(finding.cves ?? []), finding.title, ...finding.refs);
      const score = cvssScore(finding.cvss?.score) ?? null;
      const vector = score && finding.cvss?.vector ? finding.cvss.vector : null;
      const [row] = await sql`
        insert into findings (workspace_id, target_id, fingerprint, scanner, severity, scanner_severity, title, summary, fix, evidence, refs, cves, cvss_score, cvss_vector, first_seen_scan_id, last_seen_scan_id)
        values (${scan.workspaceId}, ${scan.targetId}, ${finding.fingerprint}, ${finding.scanner}, ${finding.severity}, ${finding.severity}, ${finding.title}, ${finding.summary},
                ${sql.json(finding.fix as unknown as Parameters<typeof sql.json>[0])}, ${finding.evidence}, ${sql.json([...finding.refs])}, ${[...cves]}, ${score}, ${vector}, ${scan.id}, ${scan.id})
        on conflict (target_id, fingerprint) do update set
          scanner_severity = excluded.scanner_severity, title = excluded.title, summary = excluded.summary, fix = excluded.fix,
          severity = case when findings.rule_id is null then excluded.severity else findings.severity end,
          evidence = excluded.evidence, refs = excluded.refs, cves = excluded.cves, cvss_score = excluded.cvss_score, cvss_vector = excluded.cvss_vector,
          last_seen_scan_id = excluded.last_seen_scan_id, last_seen_at = now(),
          reopened = findings.reopened or findings.status = 'fixed',
          status = case when findings.status = 'fixed' then 'open' else findings.status end,
          fixed_at = case when findings.status = 'fixed' then null else findings.fixed_at end
        returning id, severity, title, (xmax = 0) as is_new,
          (select status from findings f where f.id = findings.id) as old_status`; // Fix is plain JSON data
      const reopened = !row.is_new && row.old_status === "fixed";
      if (reopened) await sql`insert into finding_events (finding_id, kind, from_status, to_status) values (${row.id}, 'reopened', 'fixed', 'open')`;
      return { id: row.id, severity: row.severity, title: row.title, isNew: row.is_new, reopened };
    }),
  );
}

/** True when this scan's port step only checked the top ports, so it can't tell whether a port outside them closed. */
const narrowPortScan = (steps: readonly ScanStep[]): boolean => steps.some((step) => step.scanner === "ports" && step.status === "done" && step.note !== PORT_DEPTH_LABEL.full);

/**
 * Open findings this scan looked for but didn't see again are marked fixed. Only checks that finished count.
 * After a move to a plan with a smaller port scan, ports last seen by a full port scan stay open: the smaller scan never looked at them.
 */
export async function autoFix(scan: ScanRef, steps: readonly ScanStep[]): Promise<readonly string[]> {
  const finished = steps.filter((step) => step.status === "done").map((step) => step.scanner);
  if (!finished.length) return [];
  const fullPorts = sql.json([{ scanner: "ports", note: PORT_DEPTH_LABEL.full }]);
  const narrow = narrowPortScan(steps);
  const fixed = await sql`
    update findings set status = 'fixed', fixed_at = now()
    where target_id = ${scan.targetId} and status = 'open' and scanner in ${sql(finished)}
      and last_seen_scan_id is distinct from ${scan.id}
      and not (${narrow} and scanner = 'ports'
               and exists (select 1 from scans s where s.id = findings.last_seen_scan_id and s.steps @> ${fullPorts}))
    returning id`;
  await Promise.all(fixed.map((row) => sql`insert into finding_events (finding_id, kind, from_status, to_status) values (${row.id}, 'auto_fixed', 'open', 'fixed')`));
  return fixed.map((row) => String(row.id));
}

const EVIDENCE_PREVIEW = 120;
const severityOf = (value: unknown): Severity | null => SEVERITIES.find((severity) => severity === value) ?? null;

/** Findings as alert lines, read after rules have run so lowered severities show. Only the given statuses are kept. */
async function findingItems(ids: readonly string[], status: "open" | "fixed", cameBack: ReadonlySet<string> = new Set()): Promise<readonly AlertItem[]> {
  if (!ids.length) return [];
  const rows = await sql`
    select f.id, f.severity, f.title, f.evidence from findings f
    where f.id in ${sql(ids)} and f.status = ${status}
    order by array_position(${[...SEVERITIES]}::text[], f.severity), f.title`;
  return rows.map((row) => ({
    severity: severityOf(row.severity),
    title: `${String(row.title)}${cameBack.has(String(row.id)) ? " (came back)" : ""}`,
    detail: row.evidence ? String(row.evidence).split("\n")[0].slice(0, EVIDENCE_PREVIEW) : null,
    url: appUrl(`/app/findings/${String(row.id)}`),
  }));
}

/** Alerts channels about new or returning findings. Each channel keeps only the severities it wants. Accepted findings stay quiet. */
export async function alert(scan: ScanRef, saved: readonly Saved[]): Promise<void> {
  const fresh = saved.filter((item) => item.isNew || item.reopened);
  const items = await findingItems(fresh.map((item) => item.id), "open", new Set(fresh.filter((item) => item.reopened).map((item) => item.id)));
  if (items.length) await notify(scan.workspaceId, await targetEvent("finding.new", scan.targetId, items, `/app/findings?target=${scan.targetId}`));
}

/** Alerts channels about findings a scan no longer sees. */
export async function alertFixed(scan: ScanRef, ids: readonly string[]): Promise<void> {
  const items = await findingItems(ids, "fixed");
  if (items.length) await notify(scan.workspaceId, await targetEvent("finding.fixed", scan.targetId, items, `/app/findings?target=${scan.targetId}&status=fixed`));
}

/** Queues ticket work for connected trackers: new tickets, closes for fixes, reopens, and weekly checks. */
export async function syncTickets(scan: ScanRef, saved: readonly Saved[], fixed: readonly string[]): Promise<void> {
  await queueScanTickets({ workspaceId: scan.workspaceId, seen: saved, fixed });
}

/** False once a scan was stopped (by staff, or when its workspace was suspended) while it ran. */
export async function stillRunning(scanId: string): Promise<boolean> {
  const [row] = await sql`select status from scans where id = ${scanId}`;
  return row?.status === "running";
}

/** Closes a scan. A failed scan alerts the channels that want to know. */
export async function finish(scanId: string, status: "done" | "failed", error: string | null): Promise<void> {
  const [row] = await sql`update scans set status = ${status}, error = ${error}, finished_at = now() where id = ${scanId} and status = 'running' returning workspace_id, target_id`;
  if (status === "failed" && row) await alertFailed(String(row.workspace_id), String(row.target_id), scanId, error);
}

export async function alertFailed(workspaceId: string, targetId: string, scanId: string, error: string | null): Promise<void> {
  await notify(workspaceId, await targetEvent("scan.failed", targetId, [], `/app/scans/${scanId}`, error));
}

/** Saves what a scan found, marks what's gone as fixed, sends alerts, and closes the scan. Returns how many were fixed. */
export async function saveResults(scan: ScanRef, steps: readonly ScanStep[], findings: readonly FindingInput[], error: string | null): Promise<number> {
  if (!(await stillRunning(scan.id))) return 0;
  const saved = await saveFindings(scan, findings);
  const fixed = await autoFix(scan, steps);
  await applyRules(scan.workspaceId);
  await alert(scan, saved);
  await alertFixed(scan, fixed);
  await syncTickets(scan, saved, fixed);
  await finish(scan.id, error ? "failed" : "done", error);
  return fixed.length;
}
