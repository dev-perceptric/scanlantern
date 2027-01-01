// What the phone app shows that the public API doesn't have: a score per workspace, the home screen, and which findings a rescan can check.
import { canEdit, type Workspace } from "./auth";
import { sql } from "./db";
import { SEVERITIES, type Severity } from "./findings";
import { healthBand, healthScore } from "./health";
import { iso, severityCounts } from "./public-api";

export interface WorkspaceHealth {
  /** Null until a scan has finished: no findings only means "healthy" once something looked. */
  readonly score: number | null;
  readonly open: Readonly<Record<Severity, number>>;
  readonly lastScanAt: Date | null;
}

const NEVER_SCANNED: WorkspaceHealth = { score: null, open: severityCounts([]), lastScanAt: null };

/** Health of many workspaces in one query. Every id gets an entry. */
export async function workspaceHealth(ids: readonly string[]): Promise<ReadonlyMap<string, WorkspaceHealth>> {
  const rows = await sql`
    select w.id,
      (select coalesce(array_agg(f.severity), '{}') from findings f where f.workspace_id = w.id and f.status = 'open') as severities,
      (select max(s.finished_at) from scans s where s.workspace_id = w.id and s.status = 'done') as last_scan_at
    from workspaces w where w.id = any(${[...ids]}::uuid[])`;
  const found = new Map(rows.map((row): readonly [string, WorkspaceHealth] => {
    const names: readonly string[] = Array.isArray(row.severities) ? row.severities.map(String) : [];
    const open = names.flatMap((name) => SEVERITIES.filter((severity) => severity === name));
    const lastScanAt = row.last_scan_at instanceof Date ? row.last_scan_at : null;
    return [String(row.id), { score: lastScanAt ? healthScore(open) : null, open: severityCounts(open), lastScanAt }];
  }));
  return new Map(ids.map((id) => [id, found.get(id) ?? NEVER_SCANNED]));
}

export function workspaceJson(workspace: Workspace, health: WorkspaceHealth): Record<string, unknown> {
  return {
    id: workspace.id,
    name: workspace.name,
    role: workspace.role,
    can_edit: canEdit(workspace) && !workspace.suspended,
    parent_id: workspace.parentId,
    parent_name: workspace.parentName,
    suspended: workspace.suspended,
    suspended_reason: workspace.suspendedReason,
    score: health.score,
    band: health.score === null ? null : healthBand(health.score).label,
    open_findings: health.open,
    last_scan_at: iso(health.lastScanAt),
  };
}

const AFTER_ALL_SCORES = Number.MAX_SAFE_INTEGER;

/** The person's workspaces, the ones that need help first and unscanned ones last. */
export async function workspaceList(workspaces: readonly Workspace[]): Promise<readonly Record<string, unknown>[]> {
  const health = await workspaceHealth(workspaces.map((workspace) => workspace.id));
  const rank = (workspace: Workspace): number => health.get(workspace.id)?.score ?? AFTER_ALL_SCORES;
  return [...workspaces]
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map((workspace) => workspaceJson(workspace, health.get(workspace.id) ?? NEVER_SCANNED));
}
