// Ticket sync: connected trackers, the ticket for each finding, and the job queue the worker works through in order.
import { decrypt, encrypt } from "./crypto";
import { sql } from "./db";
import { SEVERITIES, type Severity } from "./findings";
import { planFor } from "./plans";
import { isTrackerKind, type Credentials, type TrackerKind } from "./trackers";

export type LinkStatus = "setup" | "ok" | "broken";
export type LinkMode = "auto" | "manual";
export type TicketState = "pending" | "open" | "closed" | "deleted";
export type JobAction = "create" | "close" | "reopen" | "comment" | "check";

/** Findings a first connect can turn into tickets at once. More than this would flood the tracker. */
export const MAX_BACKFILL = 500;
/** "Still seen" comments on a ticket someone closed by hand go out once a week at most. */
export const CHECK_DAYS = 7;

export interface TicketLink {
  readonly id: string;
  readonly workspaceId: string;
  readonly kind: TrackerKind;
  readonly site: string | null;
  readonly account: string | null;
  readonly project: string | null;
  readonly projectName: string | null;
  readonly issueType: string | null;
  readonly issueTypeName: string | null;
  readonly mode: LinkMode;
  readonly minSeverity: Severity;
  readonly includeEvidence: boolean;
  readonly status: LinkStatus;
  readonly lastError: string | null;
  readonly pausedUntil: Date | null;
  readonly createdAt: Date;
}

const severityOf = (value: unknown): Severity => SEVERITIES.find((severity) => severity === value) ?? "high";
const orNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const dateOrNull = (value: unknown): Date | null => (value instanceof Date ? value : null);
const STATUSES: readonly LinkStatus[] = ["setup", "ok", "broken"];
const statusOf = (value: unknown): LinkStatus => STATUSES.find((status) => status === value) ?? "setup";

function toLink(row: Readonly<Record<string, unknown>>): TicketLink | null {
  const kind = String(row.kind);
  if (!isTrackerKind(kind)) return null;
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    kind,
    site: orNull(row.site),
    account: orNull(row.account),
    project: orNull(row.project),
    projectName: orNull(row.project_name),
    issueType: orNull(row.issue_type),
    issueTypeName: orNull(row.issue_type_name),
    mode: row.mode === "manual" ? "manual" : "auto",
    minSeverity: severityOf(row.min_severity),
    includeEvidence: row.include_evidence === true,
    status: statusOf(row.status),
    lastError: orNull(row.last_error),
    pausedUntil: dateOrNull(row.paused_until),
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
  };
}

const LINK_COLUMNS = sql`id, workspace_id, kind, site, account, project, project_name, issue_type, issue_type_name, mode, min_severity, include_evidence, status, last_error, paused_until, created_at`;

export async function listLinks(workspaceId: string): Promise<readonly TicketLink[]> {
  const rows = await sql`select ${LINK_COLUMNS} from ticket_links where workspace_id = ${workspaceId} order by created_at`;
  return rows.map(toLink).filter((link): link is TicketLink => link !== null);
}

export async function getLink(workspaceId: string, kind: TrackerKind): Promise<TicketLink | null> {
  const [row] = await sql`select ${LINK_COLUMNS} from ticket_links where workspace_id = ${workspaceId} and kind = ${kind}`;
  return row ? toLink(row) : null;
}

/** Everything a tracker client needs. The token is decrypted only here. */
export async function credentialsFor(link: TicketLink): Promise<Credentials> {
  const [row] = await sql`select token_sealed from ticket_links where id = ${link.id}`;
  return { kind: link.kind, token: decrypt(String(row.token_sealed)), site: link.site, account: link.account, project: link.project, issueType: link.issueType };
}

/**
 * Saves a token. A new link starts in setup. A link that already has a project goes back to ok,
 * which is how fixing a revoked token resumes the queue.
 */
export async function saveConnection(workspaceId: string, kind: TrackerKind, token: string, site: string | null, account: string | null, userId: string): Promise<void> {
  await sql`
    insert into ticket_links (workspace_id, kind, site, account, token_sealed, created_by)
    values (${workspaceId}, ${kind}, ${site}, ${account}, ${encrypt(token)}, ${userId})
    on conflict (workspace_id, kind) do update set
      token_sealed = excluded.token_sealed, account = excluded.account,
      -- A different Jira site means the old project and tickets don't apply.
      project = case when ticket_links.site is distinct from excluded.site then null else ticket_links.project end,
      site = excluded.site,
      status = case when ticket_links.project is null or ticket_links.site is distinct from excluded.site then 'setup' else 'ok' end,
      last_error = null, broken_emailed = false, paused_until = null`;
}

export async function chooseProject(linkId: string, project: string, projectName: string): Promise<void> {
  await sql`
    update ticket_links set project = ${project}, project_name = ${projectName}, issue_type = null, issue_type_name = null,
      status = 'setup', last_error = null
    where id = ${linkId}`;
}

/** Back to picking a project. Syncing stops until setup is finished again. */
export async function clearProject(linkId: string): Promise<void> {
  await sql`update ticket_links set project = null, project_name = null, issue_type = null, issue_type_name = null, status = 'setup' where id = ${linkId}`;
}

export interface LinkSettings {
  readonly mode: LinkMode;
  readonly minSeverity: Severity;
  readonly includeEvidence: boolean;
  readonly issueType: string | null;
  readonly issueTypeName: string | null;
}

/** Saves settings and starts syncing. A link that was broken stays broken until its token or project is fixed. */
export async function saveSettings(linkId: string, settings: LinkSettings): Promise<void> {
  await sql`
    update ticket_links set mode = ${settings.mode}, min_severity = ${settings.minSeverity}, include_evidence = ${settings.includeEvidence},
      issue_type = coalesce(${settings.issueType}, issue_type), issue_type_name = coalesce(${settings.issueTypeName}, issue_type_name),
      status = case when status = 'setup' then 'ok' else status end
    where id = ${linkId}`;
}

/** Removes the link, its ticket records and its queue. Tickets already in the tracker stay there. */
export async function disconnect(linkId: string): Promise<void> {
  await sql`delete from ticket_links where id = ${linkId}`;
}

// ---------- Queueing ----------

const severityList = [...SEVERITIES];

async function queueJobs(linkId: string, ticketIds: readonly string[], action: JobAction, note: string | null): Promise<number> {
  if (!ticketIds.length) return 0;
  const rows = await sql`
    insert into ticket_jobs (ticket_id, link_id, action, note)
    select id, ${linkId}, ${action}, ${note} from unnest(${[...ticketIds]}::uuid[]) with ordinality as t(id, n) order by n
    returning id`;
  return rows.length;
}

/**
 * Adds a ticket record and a create job for each finding that has none on this link.
 * The unique key on (finding_id, link_id) means two racing callers still make one ticket.
 */
async function queueCreates(link: TicketLink, findingIds: readonly string[], minSeverity: Severity | null): Promise<number> {
  if (!findingIds.length) return 0;
  const rows = await sql`
    insert into finding_tickets (link_id, workspace_id, finding_id, title)
    select ${link.id}, f.workspace_id, f.id, f.title from findings f
    where f.id in ${sql([...findingIds])} and f.workspace_id = ${link.workspaceId} and f.status = 'open'
      and (${minSeverity}::text is null or array_position(${severityList}::text[], f.severity) <= array_position(${severityList}::text[], ${minSeverity}::text))
    order by array_position(${severityList}::text[], f.severity), f.first_seen_at
    on conflict (finding_id, link_id) do nothing
    returning id`;
  return queueJobs(link.id, rows.map((row) => String(row.id)), "create", null);
}

const dayLabel = (date: Date): string => date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

/** The "Create ticket" button. Also retries a ticket whose create failed. Returns false when the finding already has a live ticket. */
export async function createTicketNow(link: TicketLink, findingId: string): Promise<boolean> {
  const made = await queueCreates(link, [findingId], null);
  if (made) return true;
  const [stuck] = await sql`
    select t.id from finding_tickets t
    where t.link_id = ${link.id} and t.finding_id = ${findingId} and t.state = 'pending'
      and not exists (select 1 from ticket_jobs j where j.ticket_id = t.id and j.status in ('queued', 'running'))`;
  if (!stuck) return false;
  return (await queueJobs(link.id, [String(stuck.id)], "create", null)) > 0;
}

/** Open findings at or above a severity with no ticket on this link yet, for the first-connect question. */
export async function backfillCount(link: TicketLink, minSeverity: Severity): Promise<number> {
  const [row] = await sql`
    select count(*)::int as count from findings f
    where f.workspace_id = ${link.workspaceId} and f.status = 'open'
      and array_position(${severityList}::text[], f.severity) <= array_position(${severityList}::text[], ${minSeverity}::text)
      and not exists (select 1 from finding_tickets t where t.finding_id = f.id and t.link_id = ${link.id})`;
  return Number(row.count);
}

/** Queues tickets for open findings that existed before the link, worst first, up to MAX_BACKFILL. */
export async function backfill(link: TicketLink, minSeverity: Severity): Promise<number> {
  const rows = await sql`
    select f.id from findings f
    where f.workspace_id = ${link.workspaceId} and f.status = 'open'
      and array_position(${severityList}::text[], f.severity) <= array_position(${severityList}::text[], ${minSeverity}::text)
      and not exists (select 1 from finding_tickets t where t.finding_id = f.id and t.link_id = ${link.id})
    order by array_position(${severityList}::text[], f.severity), f.first_seen_at
    limit ${MAX_BACKFILL}`;
  return queueCreates(link, rows.map((row) => String(row.id)), minSeverity);
}

/** Links that take new work: set up, whether syncing or paused by a broken token. A broken link's jobs wait for the fix. */
async function activeLinks(workspaceId: string): Promise<readonly TicketLink[]> {
  const [workspace] = await sql`select plan from workspaces where id = ${workspaceId}`;
  if (!workspace || !planFor(String(workspace.plan)).tickets) return [];
  return (await listLinks(workspaceId)).filter((link) => link.status !== "setup" && link.project);
}

async function ticketIds(linkId: string, findingIds: readonly string[], states: readonly TicketState[]): Promise<readonly string[]> {
  if (!findingIds.length) return [];
  const rows = await sql`select id from finding_tickets where link_id = ${linkId} and finding_id in ${sql([...findingIds])} and state in ${sql([...states])} order by created_at`;
  return rows.map((row) => String(row.id));
}

export interface ScanChanges {
  readonly workspaceId: string;
  readonly seen: readonly { readonly id: string; readonly isNew: boolean; readonly reopened: boolean }[];
  readonly fixed: readonly string[];
}

/**
 * After a scan: new findings get tickets (auto links only), fixed ones close, returning ones reopen,
 * and findings still seen get a weekly check in case someone closed or deleted their ticket by hand.
 */
export async function queueScanTickets(changes: ScanChanges, when: Date = new Date()): Promise<void> {
  const links = await activeLinks(changes.workspaceId);
  if (!links.length) return;
  const fresh = changes.seen.filter((item) => item.isNew || item.reopened).map((item) => item.id);
  const reopened = changes.seen.filter((item) => item.reopened).map((item) => item.id);
  const still = changes.seen.filter((item) => !item.isNew && !item.reopened).map((item) => item.id);
  const day = dayLabel(when);
  await links.reduce(async (previous, link) => {
    await previous;
    if (link.mode === "auto") await queueCreates(link, fresh, link.minSeverity);
    await queueJobs(link.id, await ticketIds(link.id, changes.fixed, ["pending", "open"]), "close", `Verified fixed by a ScanLantern scan on ${day}.`);
    await queueJobs(link.id, await ticketIds(link.id, reopened, ["closed"]), "reopen", `A ScanLantern scan on ${day} found this problem again, so the ticket is open again.`);
    await queueChecks(link, still, day);
  }, Promise.resolve());
}

async function queueChecks(link: TicketLink, findingIds: readonly string[], day: string): Promise<void> {
  if (!findingIds.length) return;
  const rows = await sql`
    update finding_tickets t set checked_at = now()
    from findings f
    where f.id = t.finding_id and t.link_id = ${link.id} and t.finding_id in ${sql([...findingIds])} and f.status = 'open'
      and t.state in ('open', 'closed') and (t.checked_at is null or t.checked_at < now() - make_interval(days => ${CHECK_DAYS}))
    returning t.id`;
  await queueJobs(link.id, rows.map((row) => String(row.id)), "check", `Still seen by a ScanLantern scan on ${day}.`);
}

/** A risk rule or a person changed a finding's severity. Each open ticket gets a comment. */
export async function queueSeverityComment(findingId: string, from: Severity, to: Severity, reason: string | null): Promise<void> {
  await queueFindingComment(findingId, `Severity changed from ${from} to ${to}${reason ? `: ${reason}` : ""}.`);
}

/** A comment on every open ticket for a finding, like a status someone set in ScanLantern. */
export async function queueFindingComment(findingId: string, note: string): Promise<void> {
  const rows = await sql`select id, link_id from finding_tickets where finding_id = ${findingId} and state in ('pending', 'open')`;
  await Promise.all(rows.map((row) => queueJobs(String(row.link_id), [String(row.id)], "comment", note)));
}

/** A target is being removed. Its tickets stay in the tracker with a note saying so. Call before the delete. */
export async function queueTargetRemoved(workspaceId: string, targetId: string, host: string): Promise<void> {
  const rows = await sql`
    select t.id, t.link_id from finding_tickets t join findings f on f.id = t.finding_id
    where f.target_id = ${targetId} and f.workspace_id = ${workspaceId} and t.state in ('pending', 'open')`;
  const note = `${host} was removed from ScanLantern, so this ticket won't be updated anymore.`;
  await Promise.all(rows.map((row) => queueJobs(String(row.link_id), [String(row.id)], "comment", note)));
}

// ---------- Reading ----------

export interface FindingTicket {
  readonly id: string;
  readonly linkId: string;
  readonly kind: TrackerKind;
  readonly key: string | null;
  readonly url: string | null;
  readonly state: TicketState;
  /** The newest failed job's error, when the last thing we tried didn't work. */
  readonly error: string | null;
  readonly busy: boolean;
}

const TICKET_STATES: readonly TicketState[] = ["pending", "open", "closed", "deleted"];

export async function ticketsForFinding(findingId: string): Promise<readonly FindingTicket[]> {
  const rows = await sql`
    select t.id, t.link_id, l.kind, t.external_key, t.external_url, t.state,
      (select j.error from ticket_jobs j where j.ticket_id = t.id and j.status = 'failed' order by j.id desc limit 1) as error,
      exists (select 1 from ticket_jobs j where j.ticket_id = t.id and j.status in ('queued', 'running')) as busy
    from finding_tickets t join ticket_links l on l.id = t.link_id where t.finding_id = ${findingId}`;
  return rows
    .filter((row) => isTrackerKind(String(row.kind)))
    .map((row) => ({
      id: String(row.id),
      linkId: String(row.link_id),
      kind: String(row.kind) as TrackerKind, // checked by the filter above
      key: orNull(row.external_key),
      url: orNull(row.external_url),
      state: TICKET_STATES.find((state) => state === row.state) ?? "pending",
      error: orNull(row.error),
      busy: row.busy === true,
    }));
}

export interface LinkStats {
  readonly open: number;
  readonly closed: number;
  readonly queued: number;
  readonly failed: number;
}

export async function linkStats(linkId: string): Promise<LinkStats> {
  const [row] = await sql`
    select
      (select count(*)::int from finding_tickets where link_id = ${linkId} and state = 'open') as open,
      (select count(*)::int from finding_tickets where link_id = ${linkId} and state = 'closed') as closed,
      (select count(*)::int from ticket_jobs where link_id = ${linkId} and status in ('queued', 'running')) as queued,
      (select count(*)::int from ticket_jobs where link_id = ${linkId} and status = 'failed' and finished_at > now() - interval '7 days') as failed`;
  return { open: Number(row.open), closed: Number(row.closed), queued: Number(row.queued), failed: Number(row.failed) };
}
