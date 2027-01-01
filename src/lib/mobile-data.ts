// What the phone app shows that the public API doesn't have: a score per workspace, the home screen, and which findings a rescan can check.
import { canEdit, type Workspace } from "./auth";
import { sql } from "./db";
import { SEVERITIES, type Severity } from "./findings";
import { healthBand, healthScore } from "./health";
import type { MobileCaller } from "./mobile-api";
import type { Plan } from "./plans";
import { findingJson, iso, scanJson, severityCounts } from "./public-api";
import { dashboardData, findingEvents, getFinding, listFindings, listScans, looksLikeId } from "./queries";
import { AGENT_STEPS, OPT_IN_STEPS, isPickable, stepAllowed } from "./scans";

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

// ---------- Home ----------

const TOP_FINDINGS = 5;
const COMPARE_DAYS = 30;
const DAY_MS = 86_400_000;

/** Whether a scan had finished by then. Without one there is no old score to compare with. */
async function scannedBy(workspaceId: string, when: Date): Promise<boolean> {
  const [row] = await sql`select 1 from scans where workspace_id = ${workspaceId} and status = 'done' and finished_at <= ${when} limit 1`;
  return Boolean(row);
}

export async function homeData({ workspace }: MobileCaller): Promise<Record<string, unknown>> {
  const since = new Date(Date.now() - COMPARE_DAYS * DAY_MS);
  const [health, dashboard, compare, worst, [latest], [targets]] = await Promise.all([
    workspaceHealth([workspace.id]),
    dashboardData(workspace.id, since),
    scannedBy(workspace.id, since),
    listFindings(workspace.id, { status: "open", limit: TOP_FINDINGS }),
    listScans(workspace.id, undefined, 1),
    sql`select count(*)::int as count from targets where workspace_id = ${workspace.id}`,
  ]);
  const own = health.get(workspace.id) ?? NEVER_SCANNED;
  return {
    workspace: workspaceJson(workspace, own),
    change_30d: own.score !== null && compare ? own.score - healthScore(dashboard.openThen) : null,
    top_findings: worst.filter((finding) => finding.severity !== "info").map(findingJson), // info sorts last, so this never hides a worse one
    latest_scan: latest ? scanJson(latest) : null,
    target_count: Number(targets.count),
  };
}

// ---------- Findings ----------

/** Whether a normal scan looks for this problem again, and so can mark it fixed. Attack and API scans need consent on the web, and Nessus results are imported. */
export const canRescan = (scanner: string, plan: Plan): boolean =>
  AGENT_STEPS.some((step) => step === scanner && stepAllowed(step, plan)) || (isPickable(scanner) && !OPT_IN_STEPS.includes(scanner) && stepAllowed(scanner, plan));

/** One finding with its history, or undefined when it isn't in this workspace. */
export async function findingDetail({ workspace, plan }: MobileCaller, id: string): Promise<Record<string, unknown> | undefined> {
  const finding = looksLikeId(id) ? await getFinding(workspace.id, id) : undefined;
  if (!finding) return undefined;
  const history = (await findingEvents(id)).map((event) => ({ kind: event.kind, from: event.fromStatus, to: event.toStatus, note: event.note, who: event.who, at: iso(event.createdAt) }));
  return { ...findingJson(finding), can_rescan: canRescan(finding.scanner, plan), history };
}
