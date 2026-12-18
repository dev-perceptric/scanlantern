// Works the ticket queue: one job at a time per link, oldest first, so a ticket is always made before it is closed.
import { sql } from "../src/lib/db";
import { appUrl, sendMessage } from "../src/lib/email";
import { SEVERITIES, type Fix, type Severity } from "../src/lib/findings";
import { PLANS, PLAN_IDS, type PlanId } from "../src/lib/plans";
import { credentialsFor, listLinks, type JobAction, type TicketLink } from "../src/lib/tickets";
import type { TicketContent } from "../src/lib/ticket-format";
import { TRACKER_LABEL, TrackerError, trackerFor, type Tracker, type TrackerOptions } from "../src/lib/trackers";

const MAX_ATTEMPTS = 6;
const BACKOFF_BASE = 2;
const MAX_ERROR = 300;
const STUCK_MINUTES = 10;
const MAX_LINKS_PER_TICK = 20;
const DAYS_TO_KEEP_DONE = 30;
const DEFAULT_WAIT_SECONDS = 60;

/** Plans with ticket sync. A workspace that moves to another plan keeps its queue, paused, until it moves back. */
const TICKET_PLANS: readonly PlanId[] = PLAN_IDS.filter((id) => PLANS[id].tickets);

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

interface Job {
  readonly id: string;
  readonly ticketId: string;
  readonly linkId: string;
  readonly workspaceId: string;
  readonly action: JobAction;
  readonly note: string | null;
  readonly attempts: number;
  readonly externalId: string | null;
  readonly findingId: string | null;
  readonly title: string;
}

const ACTIONS: readonly JobAction[] = ["create", "close", "reopen", "comment", "check"];
const actionOf = (value: unknown): JobAction => ACTIONS.find((action) => action === value) ?? "comment";
const severityOf = (value: unknown): Severity => SEVERITIES.find((severity) => severity === value) ?? "info";

/** What the finding says, as ticket content. Null when the finding is gone. */
async function contentFor(findingId: string, includeEvidence: boolean): Promise<TicketContent | null> {
  const [row] = await sql`
    select f.title, f.severity, f.summary, f.fix, f.cves, f.evidence, t.host
    from findings f join targets t on t.id = f.target_id where f.id = ${findingId}`;
  if (!row) return null;
  const fix = row.fix as Fix | null; // findings.fix is written from a Fix by saveFindings
  return {
    title: String(row.title),
    severity: severityOf(row.severity),
    host: String(row.host),
    summary: String(row.summary ?? ""),
    steps: Array.isArray(fix?.steps) ? fix.steps.map(String) : [],
    cves: Array.isArray(row.cves) ? row.cves.map(String) : [],
    evidence: includeEvidence && row.evidence ? String(row.evidence) : null,
    link: appUrl(`/app/findings/${findingId}`),
  };
}

/** What a job did, for the job row. */
interface Done {
  readonly note: string | null;
}

class TicketRunner {
  constructor(
    private readonly job: Job,
    private readonly link: TicketLink,
    private readonly tracker: Tracker,
  ) {}

  run(): Promise<Done> {
    const steps: Readonly<Record<JobAction, () => Promise<Done>>> = {
      create: () => this.create(),
      close: () => this.close(),
      reopen: () => this.reopen(),
      comment: () => this.comment(),
      check: () => this.check(),
    };
    return steps[this.job.action]();
  }

  private async setTicket(state: "open" | "closed" | "deleted"): Promise<void> {
    await sql`update finding_tickets set state = ${state}, last_synced_at = now() where id = ${this.job.ticketId}`;
  }

  /** A ticket someone deleted in the tracker: we stop touching it, and the finding page says so. */
  private async whenGone<T>(work: () => Promise<T>): Promise<T | Done> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof TrackerError) || error.code !== "gone") throw error;
      await this.setTicket("deleted");
      return { note: "The ticket was deleted in the tracker." };
    }
  }

  private async create(): Promise<Done> {
    if (this.job.externalId) return { note: "The ticket already exists." };
    if (!this.job.findingId) return { note: "The finding is gone, so no ticket was made." };
    const content = await contentFor(this.job.findingId, this.link.includeEvidence);
    if (!content) return { note: "The finding is gone, so no ticket was made." };
    const created = await this.tracker.create(content).catch((error: unknown) => {
      if (error instanceof TrackerError && error.code === "gone") throw new TrackerError("auth", `The ${TRACKER_LABEL[this.link.kind]} project no longer exists. Pick a new one.`);
      throw error;
    });
    await sql`
      update finding_tickets set external_id = ${created.id}, external_key = ${created.key}, external_url = ${created.url},
        state = 'open', last_synced_at = now(), checked_at = now()
      where id = ${this.job.ticketId}`;
    return { note: `Made ${created.key}.` };
  }

  private async close(): Promise<Done> {
    const id = this.job.externalId;
    if (!id) return { note: "No ticket was made, so there was nothing to close." };
    return this.whenGone(async () => {
      const moved = await this.tracker.close(id, this.job.note ?? "Verified fixed by a ScanLantern scan.");
      await this.setTicket("closed");
      return { note: moved ? null : "The workflow had no way to Done from here, so we left a comment." };
    });
  }

  private async reopen(): Promise<Done> {
    const id = this.job.externalId;
    if (!id) return { note: "No ticket was made, so there was nothing to reopen." };
    return this.whenGone(async () => {
      const moved = await this.tracker.reopen(id, this.job.note ?? "A ScanLantern scan found this problem again.");
      await this.setTicket("open");
      return { note: moved ? null : "The workflow had no way back to open, so we left a comment." };
    });
  }

  private async comment(): Promise<Done> {
    const id = this.job.externalId;
    if (!id) return { note: "No ticket was made, so there was nothing to comment on." };
    return this.whenGone(async () => {
      await this.tracker.comment(id, this.job.note ?? "");
      return { note: null };
    });
  }

  /**
   * The finding is still open. If someone closed the ticket by hand we never reopen it:
   * one "still seen" comment goes out, and queueChecks keeps that to once a week.
   */
  private async check(): Promise<Done> {
    const id = this.job.externalId;
    if (!id) return { note: null };
    const state = await this.tracker.state(id);
    await this.setTicket(state);
    if (state !== "closed") return { note: state === "deleted" ? "The ticket was deleted in the tracker." : null };
    await this.tracker.comment(id, `${this.job.note ?? "Still seen by a ScanLantern scan."} The problem is still there. We won't reopen this ticket ourselves; reopen it if you want to track it.`);
    return { note: "Closed by hand while the problem is still there, so we left a comment." };
  }
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR);

/** The token stopped working or the project is gone: the link pauses, and owners and admins get one email. */
async function markBroken(link: TicketLink, message: string): Promise<void> {
  const [row] = await sql`
    update ticket_links set status = 'broken', last_error = ${message}
    where id = ${link.id} and status = 'ok' returning broken_emailed`;
  if (!row || row.broken_emailed === true) return;
  await sql`update ticket_links set broken_emailed = true where id = ${link.id}`;
  const people = await sql`
    select u.email, w.name from memberships m join users u on u.id = m.user_id join workspaces w on w.id = m.workspace_id
    where m.workspace_id = ${link.workspaceId} and m.role in ('owner', 'admin')`;
  const label = TRACKER_LABEL[link.kind];
  await Promise.all(
    people.map((person) =>
      sendMessage({
        to: String(person.email),
        subject: `${label} ticket sync is paused for ${String(person.name)}`,
        heading: `${label} ticket sync is paused`,
        lines: [message, "Tickets wait in line until you fix it. Nothing is lost."],
        action: { label: "Fix ticket sync", url: appUrl("/app/integrations") },
        footnote: "You get this because you're an owner or admin of this workspace. We send it once until the link works again.",
      }),
    ),
  );
}

const backoffMinutes = (attempts: number): number => BACKOFF_BASE ** attempts;

/** Puts the job back in line without counting a try, for waits that aren't the job's fault. */
const requeue = (jobId: string, error: string): Promise<unknown> => sql`update ticket_jobs set status = 'queued', error = ${error} where id = ${jobId}`;

async function recordFailure(job: Job, link: TicketLink, error: unknown): Promise<void> {
  const message = errorText(error);
  if (error instanceof TrackerError && error.code === "auth") {
    await requeue(job.id, message);
    await markBroken(link, message);
    return;
  }
  if (error instanceof TrackerError && error.code === "rate") {
    await requeue(job.id, message);
    await sql`update ticket_links set paused_until = now() + make_interval(secs => ${error.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS}) where id = ${link.id}`;
    return;
  }
  const attempts = job.attempts + 1;
  const retry = !(error instanceof TrackerError && error.code === "bad") && attempts < MAX_ATTEMPTS;
  await sql`
    update ticket_jobs set status = ${retry ? "queued" : "failed"}, attempts = ${attempts}, error = ${message},
      next_try_at = now() + make_interval(mins => ${backoffMinutes(attempts)}), finished_at = ${retry ? null : new Date()}
    where id = ${job.id}`;
}

/** The oldest unfinished job of each healthy link, if it's due. A job waiting on backoff holds its link's line, so order is kept. */
async function claim(): Promise<readonly Job[]> {
  await sql`update ticket_jobs set status = 'queued' where status = 'running' and next_try_at < now() - make_interval(mins => ${STUCK_MINUTES})`;
  const rows = await sql`
    with heads as (
      select distinct on (j.link_id) j.id, j.status, j.next_try_at
      from ticket_jobs j join ticket_links l on l.id = j.link_id join workspaces w on w.id = l.workspace_id
      where j.status in ('queued', 'running') and l.status = 'ok' and (l.paused_until is null or l.paused_until <= now())
        and w.plan in ${sql([...TICKET_PLANS])}
      order by j.link_id, j.id
    )
    update ticket_jobs j set status = 'running', next_try_at = now()
    from heads h, finding_tickets t, ticket_links l
    where j.id = h.id and h.status = 'queued' and h.next_try_at <= now() and t.id = j.ticket_id and l.id = j.link_id
    returning j.id, j.ticket_id, j.link_id, l.workspace_id, j.action, j.note, j.attempts, t.external_id, t.finding_id, t.title`;
  return rows.slice(0, MAX_LINKS_PER_TICK).map((row) => ({
    id: String(row.id),
    ticketId: String(row.ticket_id),
    linkId: String(row.link_id),
    workspaceId: String(row.workspace_id),
    action: actionOf(row.action),
    note: row.note ? String(row.note) : null,
    attempts: Number(row.attempts),
    externalId: row.external_id ? String(row.external_id) : null,
    findingId: row.finding_id ? String(row.finding_id) : null,
    title: String(row.title),
  }));
}

async function runJob(job: Job, options: TrackerOptions): Promise<void> {
  const link = (await listLinks(job.workspaceId)).find((item) => item.id === job.linkId);
  if (!link) return;
  try {
    const tracker = trackerFor(await credentialsFor(link), options);
    const done = await new TicketRunner(job, link, tracker).run();
    await sql`update ticket_jobs set status = 'done', attempts = ${job.attempts + 1}, error = ${done.note}, finished_at = now() where id = ${job.id}`;
    await sql`update ticket_links set last_error = null where id = ${link.id} and last_error is not null`;
    log(`ticket job ${job.id} ${job.action} done${done.note ? `: ${done.note}` : ""}`);
  } catch (error) {
    await recordFailure(job, link, error);
    log(`ticket job ${job.id} ${job.action} failed: ${errorText(error)}`);
  }
}

/** One pass: the head job of each link, links side by side. True when it did any, so the lane goes again at once. */
export async function ticketTick(options: TrackerOptions = {}): Promise<boolean> {
  const jobs = await claim();
  await Promise.all(jobs.map((job) => runJob(job, options)));
  return jobs.length > 0;
}

/** Drops finished jobs after a month. Ticket records stay. */
export async function ticketHousekeeping(): Promise<void> {
  await sql`delete from ticket_jobs where status in ('done', 'failed') and finished_at < now() - make_interval(days => ${DAYS_TO_KEEP_DONE})`;
}
