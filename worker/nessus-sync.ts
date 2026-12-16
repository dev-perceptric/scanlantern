// Syncs connected Nessus and Tenable accounts: lists their scans, then imports the picked ones that changed.
import { decrypt } from "../src/lib/crypto";
import { sql } from "../src/lib/db";
import { NessusError, parseNessus } from "../src/lib/nessus";
import { importReport } from "../src/lib/nessus-import";
import { PLANS, PLAN_IDS } from "../src/lib/plans";
import { TenableError, exportScan, listScans, type NessusAccount } from "./tenable";

const SYNC_HOURS = 6;
const MAX_ERROR = 500;
/** Nessus marks a scan "imported" when it came from a file; both have results to export. */
const FINISHED = ["completed", "imported"] as const;

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

interface Keys {
  readonly accessKey: string;
  readonly secretKey: string;
}

const isKeys = (value: unknown): value is Keys =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, "accessKey") === "string" && typeof Reflect.get(value, "secretKey") === "string";

/** Claims the account most in need of a sync: asked for first, then the longest since its last one. */
async function claimLink(): Promise<{ readonly workspaceId: string; readonly account: NessusAccount } | undefined> {
  const plans = PLAN_IDS.filter((id) => PLANS[id].nessus);
  const [link] = await sql`
    update nessus_links set sync_requested_at = null, synced_at = now(), error = null
    where workspace_id = (
      select l.workspace_id from nessus_links l join workspaces w on w.id = l.workspace_id
      where w.plan in ${sql(plans)}
        and (l.sync_requested_at is not null or l.synced_at is null or l.synced_at < now() - make_interval(hours => ${SYNC_HOURS}))
      order by l.sync_requested_at nulls last, l.synced_at nulls first
      for update of l skip locked limit 1)
    returning workspace_id, base_url, secret, allow_self_signed`;
  if (!link) return undefined;
  const keys: unknown = JSON.parse(decrypt(String(link.secret)));
  if (!isKeys(keys)) throw new Error("stored Nessus keys are unreadable");
  return { workspaceId: String(link.workspace_id), account: { baseUrl: String(link.base_url), allowSelfSigned: Boolean(link.allow_self_signed), ...keys } };
}

/** Saves the account's scan list. Scans gone from the account are removed. */
async function saveScanList(workspaceId: string, account: NessusAccount): Promise<void> {
  const scans = await listScans(account);
  const rows = scans.map((scan) => ({ workspace_id: workspaceId, scan_id: scan.id, name: scan.name, status: scan.status, modified_at: scan.modifiedAt }));
  if (rows.length) {
    await sql`
      insert into nessus_scans ${sql(rows, "workspace_id", "scan_id", "name", "status", "modified_at")}
      on conflict (workspace_id, scan_id) do update set name = excluded.name, status = excluded.status, modified_at = excluded.modified_at`;
  }
  await sql`delete from nessus_scans where workspace_id = ${workspaceId} and not (scan_id = any(${scans.map((scan) => scan.id)}::text[]))`;
}

async function importScan(workspaceId: string, account: NessusAccount, scan: { readonly scanId: string; readonly name: string; readonly modifiedAt: Date }): Promise<void> {
  const report = parseNessus(await exportScan(account, scan.scanId));
  const summary = await importReport(workspaceId, null, `Nessus scan "${scan.name}"`, report);
  await sql`update nessus_scans set imported_modified_at = ${scan.modifiedAt} where workspace_id = ${workspaceId} and scan_id = ${scan.scanId}`;
  log(`nessus ${workspaceId}: imported "${scan.name}" into ${summary.targets.length} targets, ${summary.skippedCount} hosts skipped`);
}

/** Syncs one account if any is due. Returns true when it did some work. */
export async function syncNessus(): Promise<boolean> {
  const claimed = await claimLink();
  if (!claimed) return false;
  const { workspaceId, account } = claimed;
  try {
    await saveScanList(workspaceId, account);
    const due = await sql`
      select scan_id, name, modified_at from nessus_scans
      where workspace_id = ${workspaceId} and picked and status in ${sql([...FINISHED])} and modified_at is not null
        and (imported_modified_at is null or imported_modified_at < modified_at)
      order by modified_at`;
    // One at a time, so a big account doesn't ask Nessus for many exports at once.
    await due.reduce<Promise<void>>(async (previous, row) => {
      await previous;
      await importScan(workspaceId, account, { scanId: String(row.scan_id), name: String(row.name), modifiedAt: row.modified_at });
    }, Promise.resolve());
  } catch (error) {
    const known = error instanceof TenableError || error instanceof NessusError;
    if (!known) log(`nessus ${workspaceId} sync crashed: ${error instanceof Error ? error.stack : String(error)}`);
    const message = known ? error.message : "Something went wrong on our side while syncing. We've logged it.";
    await sql`update nessus_links set error = ${message.slice(0, MAX_ERROR)} where workspace_id = ${workspaceId}`;
  }
  return true;
}
