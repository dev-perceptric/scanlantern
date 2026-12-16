// Saving a finished scan: findings, fixes, alerts and the final status. Used by the worker and by the agent API.
import { sql } from "./db";
import { appUrl, sendEmail } from "./email";
import { SEVERITY_LABEL, type FindingInput } from "./findings";
import type { ScanStep } from "./scans";

const ALERT_SEVERITIES: ReadonlySet<string> = new Set(["critical", "high"]);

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

/** Saves findings. New ones are added, fixed ones that came back are reopened, and accepted ones stay accepted. */
export async function saveFindings(scan: ScanRef, findings: readonly FindingInput[]): Promise<readonly Saved[]> {
  return Promise.all(
    findings.map(async (finding) => {
      const [row] = await sql`
        insert into findings (workspace_id, target_id, fingerprint, scanner, severity, title, summary, fix, evidence, refs, first_seen_scan_id, last_seen_scan_id)
        values (${scan.workspaceId}, ${scan.targetId}, ${finding.fingerprint}, ${finding.scanner}, ${finding.severity}, ${finding.title}, ${finding.summary},
                ${sql.json(finding.fix as unknown as Parameters<typeof sql.json>[0])}, ${finding.evidence}, ${sql.json([...finding.refs])}, ${scan.id}, ${scan.id})
        on conflict (target_id, fingerprint) do update set
          severity = excluded.severity, title = excluded.title, summary = excluded.summary, fix = excluded.fix,
          evidence = excluded.evidence, refs = excluded.refs, last_seen_scan_id = excluded.last_seen_scan_id, last_seen_at = now(),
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

/** Open findings this scan looked for but didn't see again are marked fixed. Only checks that finished count. */
export async function autoFix(scan: ScanRef, steps: readonly ScanStep[]): Promise<number> {
  const finished = steps.filter((step) => step.status === "done").map((step) => step.scanner);
  if (!finished.length) return 0;
  const fixed = await sql`
    update findings set status = 'fixed', fixed_at = now()
    where target_id = ${scan.targetId} and status = 'open' and scanner in ${sql(finished)}
      and last_seen_scan_id is distinct from ${scan.id}
    returning id`;
  await Promise.all(fixed.map((row) => sql`insert into finding_events (finding_id, kind, from_status, to_status) values (${row.id}, 'auto_fixed', 'open', 'fixed')`));
  return fixed.length;
}

export async function alert(scan: ScanRef, saved: readonly Saved[]): Promise<void> {
  const serious = saved.filter((item) => (item.isNew || item.reopened) && ALERT_SEVERITIES.has(item.severity));
  if (!serious.length) return;
  const [workspace] = await sql`select alert_email from workspaces where id = ${scan.workspaceId}`;
  if (!workspace?.alert_email) return;
  const lines = serious.map((item) => `- ${SEVERITY_LABEL[item.severity as keyof typeof SEVERITY_LABEL] ?? item.severity}: ${item.title}${item.reopened ? " (came back)" : ""}`); // severity is checked by the database
  await sendEmail({
    to: workspace.alert_email,
    subject: `ScanLantern found ${serious.length} serious problem${serious.length === 1 ? "" : "s"} on ${scan.host}`,
    text: [`Our latest scan of ${scan.host} found:`, "", ...lines, "", `See how to fix them: ${appUrl(`/app/findings?target=${scan.targetId}`)}`].join("\n"),
  });
}

export async function finish(scanId: string, status: "done" | "failed", error: string | null): Promise<void> {
  await sql`update scans set status = ${status}, error = ${error}, finished_at = now() where id = ${scanId}`;
}

/** Saves what a scan found, marks what's gone as fixed, sends alerts, and closes the scan. Returns how many were fixed. */
export async function saveResults(scan: ScanRef, steps: readonly ScanStep[], findings: readonly FindingInput[], error: string | null): Promise<number> {
  const saved = await saveFindings(scan, findings);
  const fixed = await autoFix(scan, steps);
  await alert(scan, saved);
  await finish(scan.id, error ? "failed" : "done", error);
  return fixed;
}
