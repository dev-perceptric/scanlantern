// Makes SOC 2 evidence packs: CSVs of scans, findings, history, targets, access and changes, a PDF summary,
// a controls note and a manifest of hashes, zipped. One pack at a time, apart from the scan lanes.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { randomToken, sha256 } from "../src/lib/crypto";
import { csvLine } from "../src/lib/csv";
import { sql } from "../src/lib/db";
import { EVIDENCE_DIR, MAX_PACK_BYTES, PACK_DAYS, dayText, packFileName, periodBounds, type PackSummary, type Period } from "../src/lib/evidence";
import { SCANNER_LABEL, SEVERITIES, SEVERITY_LABEL, STATUS_LABEL, isSeverity, isStatus, type Severity } from "../src/lib/findings";
import { SCHEDULE_LABEL, isSchedule } from "../src/lib/plans";
import { STEP_LABEL, stepsFor } from "../src/lib/scans";
import { renderPdf } from "./reports";
import { ZipWriter } from "./zip";

const CURSOR_ROWS = 500;
const MAX_ERROR = 300;
const STUCK_MINUTES = 30;
const OPEN_ITEMS_SHOWN = 25;
const DAY_MS = 86_400_000;
const HALF = 2;
const JSON_INDENT = 2;
/** Columns whose names say "UTC" so nobody reads them as local time. */
const UTC = "(UTC)";

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

type Cell = string | number | boolean | null | undefined;

/** A CSV file written row by row, waiting when the disk is behind. */
class CsvOut {
  rows = 0;
  private readonly stream: WriteStream;

  constructor(
    readonly name: string,
    readonly path: string,
    header: readonly string[],
  ) {
    this.stream = createWriteStream(path, { flags: "wx" });
    // A byte order mark so Excel opens the file as UTF-8.
    this.stream.write(`\uFEFF${csvLine(header)}\r\n`);
  }

  async row(cells: readonly Cell[]): Promise<void> {
    this.rows += 1;
    if (!this.stream.write(`${csvLine(cells)}\r\n`)) await once(this.stream, "drain");
  }

  async close(): Promise<void> {
    this.stream.end();
    await once(this.stream, "finish");
  }
}

const iso = (value: unknown): string => (value ? new Date(String(value)).toISOString() : "");
const days = (from: unknown, to: unknown): number | null => (from && to ? Math.max(0, Math.round((new Date(String(to)).getTime() - new Date(String(from)).getTime()) / DAY_MS)) : null);
const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const severityOf = (value: unknown): Severity => (isSeverity(text(value)) ? (text(value) as Severity) : "info"); // narrowed by isSeverity
const statusText = (value: unknown): string => (isStatus(text(value)) ? STATUS_LABEL[text(value) as keyof typeof STATUS_LABEL] : text(value)); // narrowed by isStatus
const scannerText = (value: unknown): string => SCANNER_LABEL[text(value) as keyof typeof SCANNER_LABEL] ?? text(value); // unknown names fall back to the raw value
const scheduleText = (value: unknown): string => (isSchedule(text(value)) ? SCHEDULE_LABEL[text(value) as keyof typeof SCHEDULE_LABEL] : text(value)); // narrowed by isSchedule
const scansRun = (checks: unknown): string => stepsFor(Array.isArray(checks) ? checks.map(String) : null).map((name) => STEP_LABEL[name]).join("; ");
const foundIn = (steps: unknown): number => (Array.isArray(steps) ? steps.reduce((sum: number, step: unknown) => sum + Number((step as { readonly found?: unknown } | null)?.found ?? 0), 0) : 0); // steps is stored JSON
const startedBy = (trigger: unknown, email: unknown): string => {
  const kind = text(trigger);
  if (kind === "schedule") return "Schedule";
  if (kind === "import") return "Nessus import";
  return text(email) || "A removed user";
};
const METHOD_LABEL: Readonly<Record<string, string>> = { dns: "DNS TXT record", file: "File on the website", parent: "Covered by a verified parent domain" };
const EVENT_LABEL: Readonly<Record<string, string>> = { status: "Status change", comment: "Comment", auto_fixed: "Fixed (verified by scan)", reopened: "Reopened by scan", rule: "Risk rule applied" };

const emptyCounts = (): Record<Severity, number> => ({ critical: 0, high: 0, medium: 0, low: 0, info: 0 });
function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / HALF);
  return sorted.length % HALF ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / HALF);
}

interface ArchivedTarget {
  readonly id: string;
  readonly host: string;
  readonly method: string | null;
  readonly verifiedAt: string | null;
  readonly schedule: string | null;
  readonly addedAt: string;
  readonly removedAt: string;
  readonly scans: readonly Record<string, unknown>[];
  readonly findings: readonly Record<string, unknown>[];
  readonly events: readonly Record<string, unknown>[];
}

const asRows = (value: unknown): readonly Record<string, unknown>[] => (Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null) : []);
const inPeriod = (value: unknown, from: Date, until: Date): boolean => {
  if (!value) return false;
  const when = new Date(String(value));
  return when >= from && when < until;
};

/** Counts gathered while the files are written, for the summary. */
class Tally {
  readonly found = emptyCounts();
  readonly fixed = emptyCounts();
  readonly fixDays: Readonly<Record<Severity, number[]>> = { critical: [], high: [], medium: [], low: [], info: [] };
  readonly openItems: PackSummary["openItems"][number][] = [];
  readonly scans = { total: 0, done: 0, failed: 0, scheduled: 0 };
  readonly perTarget = new Map<string, { readonly scans: number; readonly lastScan: string | null }>();

  scan(row: Record<string, unknown>, host: string): void {
    const status = text(row.status);
    this.scans.total += 1;
    if (status === "done") this.scans.done += 1;
    if (status === "failed") this.scans.failed += 1;
    if (text(row.trigger) === "schedule") this.scans.scheduled += 1;
    const target = this.perTarget.get(host) ?? { scans: 0, lastScan: null };
    this.perTarget.set(host, { scans: target.scans + 1, lastScan: iso(row.created_at) });
  }

  finding(row: Record<string, unknown>, host: string, removed: boolean, from: Date, until: Date): void {
    const severity = severityOf(row.severity);
    if (inPeriod(row.first_seen_at, from, until)) this.found[severity] += 1;
    const toFix = days(row.first_seen_at, row.fixed_at);
    if (inPeriod(row.fixed_at, from, until)) {
      this.fixed[severity] += 1;
      if (toFix !== null) this.fixDays[severity].push(toFix);
    }
    const stillOpen = !row.fixed_at || new Date(String(row.fixed_at)) >= until;
    if (stillOpen && !removed && (severity === "critical" || severity === "high")) {
      this.openItems.push({ host, title: text(row.title), severity, status: statusText(row.status), since: dayText(new Date(String(row.first_seen_at))), note: text(row.note) });
    }
  }
}

interface Job {
  readonly id: string;
  readonly workspaceId: string;
  readonly period: Period;
}

async function writeScans(job: Job, dir: string, archived: readonly ArchivedTarget[], tally: Tally, from: Date, until: Date): Promise<CsvOut> {
  const out = new CsvOut("scans.csv", join(dir, "scans.csv"), ["Scan ID", `Created ${UTC}`, `Finished ${UTC}`, "Target", "Scans run", "Started by", "Status", "Findings found", "Error", "Target removed"]);
  const add = async (row: Record<string, unknown>, host: string, removed: string): Promise<void> => {
    tally.scan(row, host);
    await out.row([text(row.id), iso(row.created_at), iso(row.finished_at), host, scansRun(row.checks), startedBy(row.trigger, row.requested_by ?? row.email), text(row.status), foundIn(row.steps), text(row.error), removed]);
  };
  await sql`
    select s.id, s.created_at, s.finished_at, s.status, s.trigger, s.checks, s.steps, s.error, u.email, t.host
    from scans s join targets t on t.id = s.target_id left join users u on u.id = s.requested_by
    where s.workspace_id = ${job.workspaceId} and s.created_at >= ${from} and s.created_at < ${until}
    order by s.created_at`.cursor(CURSOR_ROWS, async (rows) => {
    await rows.reduce(async (previous, row) => {
      await previous;
      await add(row, text(row.host), "");
    }, Promise.resolve());
  });
  await archived.reduce(async (previous, target) => {
    await previous;
    await target.scans.filter((row) => inPeriod(row.created_at, from, until)).reduce(async (before, row) => {
      await before;
      await add(row, target.host, dayText(new Date(target.removedAt)));
    }, Promise.resolve());
  }, Promise.resolve());
  await out.close();
  return out;
}

async function writeFindings(job: Job, dir: string, archived: readonly ArchivedTarget[], tally: Tally, from: Date, until: Date): Promise<CsvOut> {
  const out = new CsvOut("findings.csv", join(dir, "findings.csv"), [
    "Finding ID", "Target", "Title", "Scanner", "Severity", "Scanner severity", "Status today", `First seen ${UTC}`, `Last seen ${UTC}`, `Fixed ${UTC}`, "Days to fix", "Risk rule", "Tags", "Target removed",
  ]);
  const add = async (row: Record<string, unknown>, host: string, removed: string): Promise<void> => {
    const severity = severityOf(row.severity);
    const toFix = days(row.first_seen_at, row.fixed_at);
    tally.finding(row, host, Boolean(removed), from, until);
    const tags = Array.isArray(row.tags) ? row.tags.map(String).join("; ") : "";
    await out.row([text(row.id), host, text(row.title), scannerText(row.scanner), SEVERITY_LABEL[severity], text(row.scanner_severity), statusText(row.status), iso(row.first_seen_at), iso(row.last_seen_at), iso(row.fixed_at), toFix ?? "", text(row.rule), tags, removed]);
  };
  await sql`
    select f.id, f.title, f.scanner, f.severity, f.scanner_severity, f.status, f.first_seen_at, f.last_seen_at, f.fixed_at, f.tags, t.host, r.reason as rule,
      (select e.note from finding_events e where e.finding_id = f.id and e.kind = 'status' order by e.created_at desc limit 1) as note
    from findings f join targets t on t.id = f.target_id left join risk_rules r on r.id = f.rule_id
    where f.workspace_id = ${job.workspaceId} and f.first_seen_at < ${until} and (f.fixed_at is null or f.fixed_at >= ${from})
    order by f.first_seen_at`.cursor(CURSOR_ROWS, async (rows) => {
    await rows.reduce(async (previous, row) => {
      await previous;
      await add(row, text(row.host), "");
    }, Promise.resolve());
  });
  await archived.reduce(async (previous, target) => {
    await previous;
    const kept = target.findings.filter((row) => row.first_seen_at && new Date(String(row.first_seen_at)) < until && (!row.fixed_at || new Date(String(row.fixed_at)) >= from));
    await kept.reduce(async (before, row) => {
      await before;
      await add(row, target.host, dayText(new Date(target.removedAt)));
    }, Promise.resolve());
  }, Promise.resolve());
  await out.close();
  return out;
}

async function writeHistory(job: Job, dir: string, archived: readonly ArchivedTarget[], from: Date, until: Date): Promise<CsvOut> {
  const out = new CsvOut("finding-history.csv", join(dir, "finding-history.csv"), [`Time ${UTC}`, "Finding ID", "Target", "Finding", "Event", "From", "To", "By", "Note"]);
  const add = async (row: Record<string, unknown>, host: string): Promise<void> => {
    const by = text(row.email ?? row.by) || (row.kind === "auto_fixed" || row.kind === "reopened" ? "ScanLantern" : "A removed user");
    await out.row([iso(row.created_at), text(row.finding_id), host, text(row.title), EVENT_LABEL[text(row.kind)] ?? text(row.kind), statusText(row.from_status), statusText(row.to_status), by, text(row.note)]);
  };
  await sql`
    select e.created_at, e.finding_id, e.kind, e.from_status, e.to_status, e.note, u.email, f.title, t.host
    from finding_events e join findings f on f.id = e.finding_id join targets t on t.id = f.target_id left join users u on u.id = e.user_id
    where f.workspace_id = ${job.workspaceId} and e.created_at >= ${from} and e.created_at < ${until}
    order by e.created_at`.cursor(CURSOR_ROWS, async (rows) => {
    await rows.reduce(async (previous, row) => {
      await previous;
      await add(row, text(row.host));
    }, Promise.resolve());
  });
  await archived.reduce(async (previous, target) => {
    await previous;
    await target.events.filter((row) => inPeriod(row.created_at, from, until)).reduce(async (before, row) => {
      await before;
      await add(row, target.host);
    }, Promise.resolve());
  }, Promise.resolve());
  await out.close();
  return out;
}

async function writeTargets(job: Job, dir: string, archived: readonly ArchivedTarget[], tally: Tally, until: Date): Promise<{ readonly out: CsvOut; readonly targets: PackSummary["targets"] }> {
  const out = new CsvOut("targets.csv", join(dir, "targets.csv"), ["Target", `Added ${UTC}`, "Ownership proof", `Verified ${UTC}`, "Verification lapsed today", "Schedule today", "Scans in period", `Last scan in period ${UTC}`, `Removed ${UTC}`]);
  const live = await sql`
    select host, created_at, verify_method, verified_at, verify_lapsed, schedule from targets
    where workspace_id = ${job.workspaceId} and created_at < ${until} order by host`;
  const rows = [
    ...live.map((row) => ({ host: text(row.host), added: iso(row.created_at), method: row.verify_method ? text(row.verify_method) : null, verified: iso(row.verified_at), lapsed: Boolean(row.verify_lapsed), schedule: text(row.schedule), removed: "" })),
    ...archived.map((target) => ({ host: target.host, added: iso(target.addedAt), method: target.method, verified: iso(target.verifiedAt), lapsed: false, schedule: target.schedule ?? "off", removed: iso(target.removedAt) })),
  ];
  await rows.reduce(async (previous, row) => {
    await previous;
    const seen = tally.perTarget.get(row.host);
    const lapsed = row.lapsed ? "Yes" : "No";
    await out.row([row.host, row.added, row.method ? METHOD_LABEL[row.method] ?? row.method : "Not verified", row.verified, row.removed ? "" : lapsed, row.removed ? "" : scheduleText(row.schedule), seen?.scans ?? 0, seen?.lastScan ?? "", row.removed]);
  }, Promise.resolve());
  await out.close();
  const targets = rows.map((row) => {
    const seen = tally.perTarget.get(row.host);
    return { host: row.host, schedule: row.removed ? "Removed" : scheduleText(row.schedule), method: row.method ? METHOD_LABEL[row.method] ?? row.method : null, removedAt: row.removed ? dayText(new Date(row.removed)) : null, scans: seen?.scans ?? 0, lastScan: seen?.lastScan ?? null };
  });
  return { out, targets };
}

async function writeAccess(job: Job, dir: string): Promise<{ readonly out: CsvOut; readonly members: number; readonly without2fa: number }> {
  const out = new CsvOut("access.csv", join(dir, "access.csv"), ["Email", "Name", "Role", "Access through", "Two-step login on", `Joined ${UTC}`]);
  const rows = await sql`
    select u.email, u.name, m.role, u.totp_enabled, m.created_at, null as via from memberships m join users u on u.id = m.user_id where m.workspace_id = ${job.workspaceId}
    union all
    select u.email, u.name, m.role, u.totp_enabled, m.created_at, p.name as via
    from workspaces w join workspaces p on p.id = w.parent_id join memberships m on m.workspace_id = p.id join users u on u.id = m.user_id
    where w.id = ${job.workspaceId}
    order by email`;
  await rows.reduce(async (previous, row) => {
    await previous;
    await out.row([text(row.email), text(row.name), text(row.role), row.via ? `IT provider workspace: ${text(row.via)}` : "This workspace", row.totp_enabled ? "Yes" : "No", iso(row.created_at)]);
  }, Promise.resolve());
  await out.close();
  const people = new Set(rows.map((row) => text(row.email)));
  const without = new Set(rows.filter((row) => !row.totp_enabled).map((row) => text(row.email)));
  return { out, members: people.size, without2fa: without.size };
}

async function writeChanges(job: Job, dir: string, from: Date, until: Date): Promise<CsvOut> {
  const out = new CsvOut("changes.csv", join(dir, "changes.csv"), [`Time ${UTC}`, "By", "Action", "Details", "IP address"]);
  await sql`
    select a.created_at, u.email, a.action, a.detail, a.ip from audit_log a left join users u on u.id = a.user_id
    where a.workspace_id = ${job.workspaceId} and a.created_at >= ${from} and a.created_at < ${until}
    order by a.created_at`.cursor(CURSOR_ROWS, async (rows) => {
    await rows.reduce(async (previous, row) => {
      await previous;
      await out.row([iso(row.created_at), text(row.email) || "ScanLantern or a removed user", text(row.action), JSON.stringify(row.detail ?? {}), text(row.ip)]);
    }, Promise.resolve());
  });
  await out.close();
  return out;
}

function controlsNote(period: Period): string {
  return `# How this pack is commonly used for SOC 2

Period: ${period.start} to ${period.end} (UTC). This note lists the SOC 2 points these files are commonly used to support.
Your auditor decides what counts as evidence for your controls. ScanLantern does not certify compliance.

| File | Commonly used for |
| --- | --- |
| summary.pdf | An overview for the auditor: what was scanned, how often, what was found and how fast it was fixed |
| scans.csv | CC7.1: vulnerability scans ran on a regular schedule during the period |
| findings.csv | CC7.1 and CC7.2: weak spots were found, rated by severity and tracked until fixed |
| finding-history.csv | CC7.2 and CC4.2: each finding's status changes, who made them, and notes on accepted risks |
| targets.csv | CC7.1: the systems in scope, and proof the company owns them |
| access.csv | CC6.1 and CC6.2: who can see and change the scan setup, and whether they use two-step login |
| changes.csv | CC8.1: changes to schedules, risk rules and targets during the period |
| manifest.json | A SHA-256 hash of every file, so anyone can check nothing was changed after the pack was made |

Notes:

- Times are in UTC.
- "Status today", "Verification lapsed today" and "Schedule today" show the state when the pack was made. History during the period is in finding-history.csv and changes.csv.
- Targets removed during the period are included and marked in the "Target removed" column.
- Check a file's hash on macOS or Linux with: shasum -a 256 scans.csv
`;
}

async function fileHash(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

async function loadArchived(job: Job, from: Date, until: Date): Promise<readonly ArchivedTarget[]> {
  const rows = await sql`
    select id, host, verify_method, verified_at, schedule, added_at, archived_at, scans, findings, events from archived_targets
    where workspace_id = ${job.workspaceId} and archived_at >= ${from} and added_at < ${until} order by host`;
  return rows.map((row) => ({
    id: text(row.id),
    host: text(row.host),
    method: row.verify_method ? text(row.verify_method) : null,
    verifiedAt: row.verified_at ? iso(row.verified_at) : null,
    schedule: row.schedule ? text(row.schedule) : null,
    addedAt: iso(row.added_at),
    removedAt: iso(row.archived_at),
    scans: asRows(row.scans),
    findings: asRows(row.findings),
    events: asRows(row.events),
  }));
}

/** Most severe first, in the order SEVERITIES lists them. */
const severityRank = (severity: Severity): number => SEVERITIES.indexOf(severity);

/** Builds the pack's files into a temp folder, renders the summary, zips it and moves it into place. */
async function buildPack(job: Job): Promise<void> {
  const [workspace] = await sql`select name, created_at from workspaces where id = ${job.workspaceId}`;
  if (!workspace) throw new Error("The workspace no longer exists.");
  const { from, until } = periodBounds(job.period);
  const dir = await mkdtemp(join(tmpdir(), "evidence-"));
  try {
    const archived = await loadArchived(job, from, until);
    const tally = new Tally();
    const scans = await writeScans(job, dir, archived, tally, from, until);
    const findings = await writeFindings(job, dir, archived, tally, from, until);
    const history = await writeHistory(job, dir, archived, from, until);
    const targets = await writeTargets(job, dir, archived, tally, until);
    const access = await writeAccess(job, dir);
    const changes = await writeChanges(job, dir, from, until);
    const csvs = [scans, findings, history, targets.out, access.out, changes];
    const created = new Date(String(workspace.created_at));
    const openItems = [...tally.openItems].sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.since.localeCompare(b.since));
    const summary: PackSummary = {
      workspace: text(workspace.name),
      period: job.period,
      dataFrom: created > from ? dayText(created) : null,
      made: new Date().toISOString(),
      targets: targets.targets,
      scans: tally.scans,
      found: tally.found,
      fixed: tally.fixed,
      daysToFix: { critical: median(tally.fixDays.critical), high: median(tally.fixDays.high), medium: median(tally.fixDays.medium), low: median(tally.fixDays.low), info: median(tally.fixDays.info) },
      openItems: openItems.slice(0, OPEN_ITEMS_SHOWN),
      openItemsMore: Math.max(0, openItems.length - OPEN_ITEMS_SHOWN),
      members: access.members,
      membersWithout2fa: access.without2fa,
      files: csvs.map((csv) => ({ name: csv.name, rows: csv.rows })),
    };

    // The summary page reads this row with a one-time token, so Chromium can print it without a login.
    const token = randomToken();
    await sql`update evidence_packs set summary = ${sql.json(JSON.parse(JSON.stringify(summary)))}, render_token = ${sha256(token)} where id = ${job.id}`;
    const pdf = await renderPdf(`${process.env.REPORT_RENDER_URL ?? "http://web:3000"}/e/${token}?print=1`);
    await sql`update evidence_packs set render_token = null where id = ${job.id}`;
    await writeFile(join(dir, "summary.pdf"), pdf, { flag: "wx" });
    await writeFile(join(dir, "controls.md"), controlsNote(job.period), { flag: "wx" });

    const names = ["summary.pdf", ...csvs.map((csv) => csv.name), "controls.md"];
    const hashes = await Promise.all(names.map(async (name) => ({ name, sha256: await fileHash(join(dir, name)), bytes: (await stat(join(dir, name))).size })));
    const manifest = { workspace: summary.workspace, period_start: job.period.start, period_end: job.period.end, made_at: summary.made, made_by: "ScanLantern (scanlantern.com)", files: hashes };
    await writeFile(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, JSON_INDENT)}\n`, { flag: "wx" });

    await mkdir(EVIDENCE_DIR, { recursive: true });
    const fileName = packFileName(summary.workspace, job.period);
    const partPath = join(EVIDENCE_DIR, `${job.id}.zip.part`);
    await rm(partPath, { force: true });
    const zip = await ZipWriter.create(partPath, MAX_PACK_BYTES);
    try {
      await [...names, "manifest.json"].reduce(async (previous, name) => {
        await previous;
        await zip.addFile(name, join(dir, name));
      }, Promise.resolve());
      const size = await zip.finish();
      const finalPath = join(EVIDENCE_DIR, `${job.id}.zip`);
      await rename(partPath, finalPath);
      const digest = await fileHash(finalPath);
      await sql`
        update evidence_packs set status = 'ready', file_name = ${fileName}, size = ${size}, sha256 = ${digest}, error = null,
          finished_at = now(), expires_at = now() + make_interval(days => ${PACK_DAYS})
        where id = ${job.id}`;
      log(`evidence pack ${job.id} ready (${size} bytes, ${tally.scans.total} scans)`);
    } catch (error) {
      await zip.abandon();
      await rm(partPath, { force: true });
      throw error;
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Takes the oldest waiting pack. */
async function claimPack(): Promise<Job | undefined> {
  const [row] = await sql`
    update evidence_packs set status = 'building', started_at = now()
    where id = (select id from evidence_packs where status = 'queued' order by created_at limit 1 for update skip locked)
    returning id, workspace_id, to_char(period_start, 'YYYY-MM-DD') as start, to_char(period_end, 'YYYY-MM-DD') as end`;
  return row ? { id: text(row.id), workspaceId: text(row.workspace_id), period: { start: text(row.start), end: text(row.end) } } : undefined;
}

/** One pass: build one pack. True when it built one, so the lane goes again at once. */
export async function evidenceTick(): Promise<boolean> {
  const job = await claimPack();
  if (!job) return false;
  await buildPack(job).catch(async (error: unknown) => {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR);
    log(`evidence pack ${job.id} failed: ${message}`);
    await sql`update evidence_packs set status = 'failed', error = ${message}, render_token = null, finished_at = now() where id = ${job.id}`;
  });
  return true;
}

/** Fails packs stuck while building, and deletes the files of expired ones. */
export async function evidenceHousekeeping(): Promise<void> {
  await sql`
    update evidence_packs set status = 'failed', error = 'Took too long to make. Try again.', render_token = null, finished_at = now()
    where status = 'building' and started_at < now() - make_interval(mins => ${STUCK_MINUTES})`;
  const expired = await sql`update evidence_packs set status = 'expired' where status = 'ready' and expires_at < now() returning id`;
  await Promise.all(expired.map((row) => rm(join(EVIDENCE_DIR, `${text(row.id)}.zip`), { force: true })));
}

/** At start-up: packs left half-built by a restart are failed, and their partial files removed. Only one worker runs. */
export async function failInterruptedPacks(): Promise<void> {
  const stopped = await sql`
    update evidence_packs set status = 'failed', error = 'Stopped by a restart. Try again.', render_token = null, finished_at = now()
    where status = 'building' returning id`;
  await Promise.all(stopped.map((row) => rm(join(EVIDENCE_DIR, `${text(row.id)}.zip.part`), { force: true })));
}
