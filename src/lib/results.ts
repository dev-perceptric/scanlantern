// Saving a finished scan: findings, fixes, alerts and the final status. Used by the worker and by the agent API.
import { sql } from "./db";
import { appUrl, sendMessage } from "./email";
import { SEVERITY_LABEL, cvssScore, type FindingInput } from "./findings";
import { applyRules, cvesIn } from "./risk";
import { PORT_DEPTH_LABEL } from "./plans";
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
export async function autoFix(scan: ScanRef, steps: readonly ScanStep[]): Promise<number> {
  const finished = steps.filter((step) => step.status === "done").map((step) => step.scanner);
  if (!finished.length) return 0;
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
  return fixed.length;
}

/** Emails new or returning critical and high findings, after rules have run: accepted ones and ones a rule lowered stay quiet. */
export async function alert(scan: ScanRef, saved: readonly Saved[]): Promise<void> {
  const fresh = saved.filter((item) => item.isNew || item.reopened);
  if (!fresh.length) return;
  const now = await sql`select id, severity from findings where id in ${sql(fresh.map((item) => item.id))} and status = 'open'`;
  const severityNow = new Map(now.map((row) => [String(row.id), String(row.severity)]));
  const serious = fresh.filter((item) => ALERT_SEVERITIES.has(severityNow.get(item.id) ?? "")).map((item) => ({ ...item, severity: severityNow.get(item.id) ?? item.severity }));
  if (!serious.length) return;
  const [workspace] = await sql`select alert_email from workspaces where id = ${scan.workspaceId}`;
  if (!workspace?.alert_email) return;
  const lines = serious.map((item) => `- ${SEVERITY_LABEL[item.severity as keyof typeof SEVERITY_LABEL] ?? item.severity}: ${item.title}${item.reopened ? " (came back)" : ""}`); // severity is checked by the database
  await sendMessage({
    to: workspace.alert_email,
    subject: `ScanLantern found ${serious.length} serious problem${serious.length === 1 ? "" : "s"} on ${scan.host}`,
    heading: `${serious.length} serious problem${serious.length === 1 ? "" : "s"} on ${scan.host}`,
    lines: [`Our latest scan of ${scan.host} found:`, ...lines, "Each one comes with plain steps to fix it."],
    action: { label: "See how to fix them", url: appUrl(`/app/findings?target=${scan.targetId}`) },
    footnote: "You get this email because it's the alert address in your ScanLantern settings.",
  });
}

export async function finish(scanId: string, status: "done" | "failed", error: string | null): Promise<void> {
  await sql`update scans set status = ${status}, error = ${error}, finished_at = now() where id = ${scanId}`;
}

/** Saves what a scan found, marks what's gone as fixed, sends alerts, and closes the scan. Returns how many were fixed. */
export async function saveResults(scan: ScanRef, steps: readonly ScanStep[], findings: readonly FindingInput[], error: string | null): Promise<number> {
  const saved = await saveFindings(scan, findings);
  const fixed = await autoFix(scan, steps);
  await applyRules(scan.workspaceId);
  await alert(scan, saved);
  await finish(scan.id, error ? "failed" : "done", error);
  return fixed;
}
