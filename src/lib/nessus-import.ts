// Saving Nessus results: each host in the file goes to the target it belongs to, as one finished "import" scan per target.
import { Resolver } from "node:dns/promises";
import { ipInNetwork } from "./agent";
import { sql } from "./db";
import type { FindingInput } from "./findings";
import { hostPrefix, NessusError, type NessusHost, type NessusReport } from "./nessus";
import { alert, alertFixed, saveFindings, syncTickets, type ScanRef } from "./results";
import { applyRules } from "./risk";
import type { ScanStep } from "./scans";

const DNS_TIMEOUT_MS = 2000;
const MAX_FINDINGS = 20_000;
const MAX_NOTE = 200;
const MAX_SKIPPED = 50;

/** A target hosts can be matched to. */
export interface ImportTarget {
  readonly id: string;
  readonly host: string;
  /** True for a private network scanned by an agent, like 10.0.0.0/24. */
  readonly network: boolean;
  /** Public addresses a domain target points to. Empty for networks. */
  readonly ips: readonly string[];
}

export interface ImportedTarget {
  readonly id: string;
  readonly host: string;
  readonly hosts: number;
  readonly found: number;
  readonly fixed: number;
}

export interface ImportSummary {
  readonly targets: readonly ImportedTarget[];
  /** Hosts that matched no target, as Nessus named them. */
  readonly skipped: readonly string[];
  readonly skippedCount: number;
}

/**
 * Which target a Nessus host belongs to. A name match wins, then a private network that holds its IP,
 * then a domain that points to its IP. Targets come shortest name first, so a main domain beats its subdomains.
 */
export function matchHost(host: NessusHost, targets: readonly ImportTarget[]): ImportTarget | undefined {
  const byName = targets.find((target) => !target.network && host.names.includes(target.host));
  const ip = host.ip;
  if (byName || !ip) return byName;
  return targets.find((target) => target.network && ipInNetwork(ip, target.host)) ?? targets.find((target) => target.ips.includes(ip));
}

/** Groups hosts by target. Hosts with no target are returned on their own. */
export function groupHosts(hosts: readonly NessusHost[], targets: readonly ImportTarget[]): { readonly groups: ReadonlyMap<ImportTarget, readonly NessusHost[]>; readonly skipped: readonly NessusHost[] } {
  const pairs = hosts.map((host) => ({ host, target: matchHost(host, targets) }));
  const groups = new Map<ImportTarget, readonly NessusHost[]>();
  pairs.forEach(({ host, target }) => {
    if (target) groups.set(target, [...(groups.get(target) ?? []), host]);
  });
  return { groups, skipped: pairs.filter((pair) => !pair.target).map((pair) => pair.host) };
}

/** One finding per fingerprint. The same host can appear twice in a file. */
const unique = (findings: readonly FindingInput[]): readonly FindingInput[] => [...new Map(findings.map((finding) => [finding.fingerprint, finding])).values()];

async function workspaceTargets(workspaceId: string): Promise<readonly ImportTarget[]> {
  const rows = await sql`select id, host, agent_id from targets where workspace_id = ${workspaceId} order by length(host), host`;
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 1 });
  return Promise.all(
    rows.map(async (row): Promise<ImportTarget> => {
      const network = row.agent_id !== null;
      const ips = network ? [] : await resolver.resolve4(String(row.host)).catch((): string[] => []);
      return { id: String(row.id), host: String(row.host), network, ips };
    }),
  );
}

/** Saves one target's hosts as a finished scan. Open Nessus findings on those hosts that this file no longer has are marked fixed. */
async function saveTarget(workspaceId: string, userId: string | null, source: string, target: ImportTarget, hosts: readonly NessusHost[]): Promise<ImportedTarget> {
  const findings = unique(hosts.flatMap((host) => host.findings));
  const note = `${source}, ${hosts.length} host${hosts.length === 1 ? "" : "s"}`.slice(0, MAX_NOTE);
  const steps: readonly ScanStep[] = [{ scanner: "nessus", status: "done", found: findings.length, note }];
  // Saved as done straight away, so it never blocks a real scan of the same target.
  const [scan] = await sql`
    insert into scans (workspace_id, target_id, requested_by, trigger, checks, status, steps, started_at, finished_at)
    values (${workspaceId}, ${target.id}, ${userId}, 'import', ${["nessus"]}::text[], 'done',
            ${sql.json(steps as unknown as Parameters<typeof sql.json>[0])}, now(), now())
    returning id`; // ScanStep is plain JSON data
  const ref: ScanRef = { id: String(scan.id), workspaceId, targetId: target.id, host: target.host };
  const saved = await saveFindings(ref, findings);
  const prefixes = hosts.map((host) => hostPrefix(host.key));
  const fixed = await sql`
    update findings set status = 'fixed', fixed_at = now()
    where target_id = ${target.id} and scanner = 'nessus' and status = 'open' and last_seen_scan_id is distinct from ${ref.id}
      and exists (select 1 from unnest(${prefixes}::text[]) as prefix where starts_with(fingerprint, prefix))
    returning id`;
  await Promise.all(fixed.map((row) => sql`insert into finding_events (finding_id, kind, from_status, to_status) values (${row.id}, 'auto_fixed', 'open', 'fixed')`));
  await applyRules(workspaceId);
  await alert(ref, saved);
  await alertFixed(ref, fixed.map((row) => String(row.id)));
  await syncTickets(ref, saved, fixed.map((row) => String(row.id)));
  return { id: target.id, host: target.host, hosts: hosts.length, found: findings.length, fixed: fixed.length };
}

/** Saves a Nessus report into the workspace. `source` says where it came from, like "File scan.nessus". */
export async function importReport(workspaceId: string, userId: string | null, source: string, report: NessusReport): Promise<ImportSummary> {
  const total = report.hosts.reduce((sum, host) => sum + host.findings.length, 0);
  if (total > MAX_FINDINGS) throw new NessusError(`That report has ${total.toLocaleString("en-US")} problems. Split it into smaller scans, up to ${MAX_FINDINGS.toLocaleString("en-US")} each.`);
  const { groups, skipped } = groupHosts(report.hosts, await workspaceTargets(workspaceId));
  const targets = await Promise.all([...groups].map(([target, hosts]) => saveTarget(workspaceId, userId, source, target, hosts)));
  return { targets, skipped: skipped.slice(0, MAX_SKIPPED).map((host) => host.names[0] ?? host.key), skippedCount: skipped.length };
}
