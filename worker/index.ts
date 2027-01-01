// The scan worker: takes scans from the queue, runs each check, saves findings, and sends alerts.
import { API_KIND_LABEL } from "../src/lib/api";
import { sql } from "../src/lib/db";
import { checkEmail } from "../src/lib/checks/email";
import { checkHeaders } from "../src/lib/checks/headers";
import { alert, alertFailed, alertFixed, autoFix, finish, saveFindings, stillRunning, syncTickets } from "../src/lib/results";
import { notify, targetEvent } from "../src/lib/alerts";
import { alertTick } from "./alerts";
import { badHashTick, fileCallbackTick, fileHousekeeping } from "./files";
import { applyRules } from "../src/lib/risk";
import { SEVERITY_LABEL, type FindingInput, type Scanner } from "../src/lib/findings";
import { resolvePublic, rootDomain } from "../src/lib/net";
import { LOGIN_METHOD_LABEL, type LoginSetup } from "../src/lib/login";
import { getTargetApi, getTargetLogin } from "../src/lib/queries";
import { PORT_DEPTH_LABEL, isSchedule, planFor, type PortDepth } from "../src/lib/plans";
import { AGENT_STEPS, stepsFor, type ScanStep, type StepName } from "../src/lib/scans";
import { nextRun } from "../src/lib/schedule";
import { cleanNames, keepBest, lookUp, pickForLookup, wildcardAddresses, type Subdomain } from "../src/lib/subdomains";
import { checkOwnership } from "../src/lib/verify";
import { portRange } from "../src/lib/openvas";
import { clearOpenvasLeftovers, scanOpenvas, type OpenvasSkip } from "./gvm";
import { refreshCveScores } from "./cve-scores";
import { reportTick } from "./reports";
import { evidenceHousekeeping, evidenceTick, failInterruptedPacks } from "./evidence";
import { ticketHousekeeping, ticketTick } from "./tickets";
import { purgeArchivedTargets } from "../src/lib/evidence";
import { purgeToolResults } from "../src/lib/tools/purge";
import { deleteExpiredSessions } from "../src/lib/mobile-session";
import { reportStatus } from "./status";
import { syncNessus } from "./nessus-sync";
import { findSubdomains, scanApi, scanNuclei, scanPorts, scanSsl, scanZap } from "./tools";

const IDLE_POLL_MS = 5000;
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? "2");
const STALE_MINUTES = 15;
const HEARTBEAT_MS = 60_000;
const RECHECK_DAYS = 30;
const NESSUS_POLL_MS = 15_000;
const CVE_POLL_MS = 600_000;
const REPORT_POLL_MS = 15_000;
const ALERT_POLL_MS = 5_000;
const EVIDENCE_POLL_MS = 10_000;
const HOURLY_CHORES_MS = 3_600_000;

interface ClaimedScan {
  readonly id: string;
  readonly workspaceId: string;
  readonly targetId: string;
  readonly host: string;
  readonly verifyToken: string;
  readonly needsRecheck: boolean;
  /** Scans picked for this run, or null for all. */
  readonly checks: readonly string[] | null;
  /** How many ports this workspace's plan scans. */
  readonly ports: PortDepth;
  /** True when the plan includes attack scans and someone agreed to them for this target. */
  readonly attackOk: boolean;
  /** True when the plan lets scans log in. */
  readonly loginOk: boolean;
  /** True when the plan includes the OpenVAS scan. */
  readonly openvasOk: boolean;
}

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

// ---------- Housekeeping ----------

async function paused(): Promise<boolean> {
  const [row] = await sql`select value from app_settings where key = 'scans_paused'`;
  return row?.value === true;
}

/** Queues scans for targets whose schedule is due, and moves their next run forward. */
async function queueScheduled(): Promise<void> {
  const due = await sql`
    select id, workspace_id, schedule, schedule_start, schedule_tz,
      case when agent_id is null then schedule_checks else ${[...AGENT_STEPS]}::text[] end as schedule_checks from targets
    where schedule <> 'off' and next_run_at <= now() and verified_at is not null and not verify_lapsed and paused_at is null
      and workspace_id not in (select id from workspaces where suspended_at is not null)`;
  await Promise.all(
    due.map(async (target) => {
      const schedule = String(target.schedule);
      const rule = { schedule: isSchedule(schedule) ? schedule : "off", start: String(target.schedule_start ?? ""), timeZone: String(target.schedule_tz ?? "") } as const;
      const next = nextRun(rule, new Date());
      // No next run means a one-time scan, or a rule we can't read. Turn it off so it fires only this once.
      await sql`update targets set next_run_at = ${next}, schedule = ${next ? schedule : "off"} where id = ${target.id}`;
      await sql`
        insert into scans (workspace_id, target_id, trigger, checks) values (${target.workspace_id}, ${target.id}, 'schedule', ${target.schedule_checks})
        on conflict (target_id) where status in ('queued','running') do nothing`;
    }),
  );
}

/** A scan whose worker died stops sending heartbeats. Mark it failed so the target can be scanned again. */
async function failStale(): Promise<void> {
  const stale = await sql`
    update scans set status = 'failed', finished_at = now(), error = 'The scan stopped responding. Please try again.'
    where status = 'running' and heartbeat_at < now() - ${STALE_MINUTES} * interval '1 minute'
    returning id, workspace_id, target_id, error`;
  await Promise.all(stale.map((row) => alertFailed(String(row.workspace_id), String(row.target_id), String(row.id), String(row.error))));
}

async function claim(): Promise<ClaimedScan | undefined> {
  const [row] = await sql`
    update scans set status = 'running', started_at = now(), heartbeat_at = now()
    where id = (
      select s.id from scans s join targets t on t.id = s.target_id join workspaces w on w.id = s.workspace_id
      where s.status = 'queued' and t.verified_at is not null and t.agent_id is null and t.paused_at is null and w.suspended_at is null
      order by s.created_at for update of s skip locked limit 1)
    returning id, workspace_id, target_id, checks`;
  if (!row) return undefined;
  const [target] = await sql`
    select t.host, t.verify_token, t.verify_checked_at < now() - ${RECHECK_DAYS} * interval '1 day' as needs_recheck, w.plan, t.attack_ok_at
    from targets t join workspaces w on w.id = t.workspace_id where t.id = ${row.target_id}`;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    targetId: row.target_id,
    host: target.host,
    verifyToken: target.verify_token,
    needsRecheck: Boolean(target.needs_recheck),
    checks: Array.isArray(row.checks) ? row.checks.map(String) : null,
    ports: planFor(String(target.plan)).ports,
    attackOk: planFor(String(target.plan)).attack && Boolean(target.attack_ok_at),
    loginOk: planFor(String(target.plan)).login,
    openvasOk: planFor(String(target.plan)).openvas,
  };
}

// ---------- One scan ----------

type Check = (host: string, ip: string) => Promise<readonly FindingInput[] | "skip">;

const CHECKS: Readonly<Record<Exclude<Scanner, "ports" | "api" | "zap" | "attack" | "openvas" | "agent" | "nessus">, Check>> = {
  email: async (host) => (rootDomain(host) === host ? (await checkEmail(host)).findings : "skip"),
  headers: async (host) => (await checkHeaders(host)).findings,
  ssl: async (host, ip) => scanSsl(host, ip),
  nuclei: async (host) => scanNuclei(host),
};

interface StepResult {
  readonly found: number;
  readonly findings: readonly FindingInput[];
  readonly note?: string;
}

/** What the steps before this one did. The OpenVAS scan reuses the open ports the port scan found. */
interface Earlier {
  readonly steps: readonly ScanStep[];
  readonly findings: readonly FindingInput[];
}

type Step = (scan: ClaimedScan, ip: string, earlier: Earlier) => Promise<StepResult | "skip" | OpenvasSkip>;

const fromCheck = (check: Check): Step => async (scan, ip) => {
  const result = await check(scan.host, ip);
  return result === "skip" ? "skip" : { found: result.length, findings: result };
};

/** Saves every name, keeping when each was first seen. Returns the names this scan saw for the first time. */
async function saveSubdomains(scan: ClaimedScan, found: readonly Subdomain[]): Promise<readonly Subdomain[]> {
  const saved = await Promise.all(
    found.map(async (item) => {
      const [row] = await sql`
        insert into subdomains (workspace_id, target_id, host, addresses, cname, sources, first_seen_scan_id, last_seen_scan_id)
        values (${scan.workspaceId}, ${scan.targetId}, ${item.host}, ${[...item.addresses]}::text[], ${item.cname}, ${[...item.sources]}::text[], ${scan.id}, ${scan.id})
        on conflict (target_id, host) do update set
          addresses = excluded.addresses, cname = excluded.cname, sources = excluded.sources,
          last_seen_scan_id = excluded.last_seen_scan_id, last_seen_at = now()
        returning (xmax = 0) as is_new`;
      return { item, isNew: Boolean(row.is_new) };
    }),
  );
  return saved.filter((entry) => entry.isNew).map((entry) => entry.item);
}

/** Alerts channels about new live subdomains. The first search finds everything at once, so it sends nothing. */
async function alertSubdomains(scan: ClaimedScan, fresh: readonly Subdomain[], firstSearch: boolean): Promise<void> {
  const live = fresh.filter((item) => item.addresses.length);
  if (firstSearch || !live.length) return;
  const items = live.map((item) => ({ severity: null, title: item.host, detail: item.addresses[0] ?? null, url: null }));
  await notify(scan.workspaceId, await targetEvent("subdomain.new", scan.targetId, items, `/app/targets/${scan.targetId}#subdomains`));
}

/** Finds subdomains of a main domain from public sources. Subdomain targets are skipped: their main domain covers them. */
const discoverSubdomains: Step = async (scan) => {
  if (rootDomain(scan.host) !== scan.host) return "skip";
  const [{ count }] = await sql`select count(*)::int as count from subdomains where target_id = ${scan.targetId}`;
  const names = cleanNames(await findSubdomains(scan.host), scan.host);
  const [looked, wildcard] = await Promise.all([lookUp(pickForLookup(names)), wildcardAddresses(scan.host)]);
  const found = keepBest(looked, wildcard);
  const fresh = await saveSubdomains(scan, found);
  await alertSubdomains(scan, fresh, count === 0);
  const live = found.filter((item) => item.addresses.length).length;
  const capped = names.length > found.length ? `, list capped at ${found.length}` : "";
  return { found: names.length, findings: [], note: `${live} live, ${fresh.length} new${capped}` };
};

/** The target's login, when the plan allows logged-in scans and one is set up. */
async function loginFor(scan: ClaimedScan): Promise<LoginSetup | undefined> {
  return scan.loginOk ? getTargetLogin(scan.targetId) : undefined;
}

const withLogin = (note: string, login: LoginSetup | undefined): string => [note, login ? `logged in with ${LOGIN_METHOD_LABEL[login.method].toLowerCase()}` : ""].filter(Boolean).join(", ");

async function zapStep(scan: ClaimedScan, mode: "zap" | "attack"): Promise<StepResult | "skip"> {
  const login = await loginFor(scan);
  const result = await scanZap(scan.host, mode, login);
  return result === "skip" ? "skip" : { found: result.length, findings: result, note: withLogin("", login) || undefined };
}

const STEPS: Readonly<Record<StepName, Step>> = {
  subdomains: discoverSubdomains,
  email: fromCheck(CHECKS.email),
  headers: fromCheck(CHECKS.headers),
  zap: async (scan) => zapStep(scan, "zap"),
  ports: async (scan, ip) => {
    const findings = await scanPorts(ip, scan.ports);
    return { found: findings.length, findings, note: PORT_DEPTH_LABEL[scan.ports] };
  },
  ssl: fromCheck(CHECKS.ssl),
  nuclei: fromCheck(CHECKS.nuclei),
  openvas: async (scan, ip, earlier) => {
    if (!scan.openvasOk) return "skip";
    const portScanDone = earlier.steps.some((step) => step.scanner === "ports" && step.status === "done");
    const ports = portRange(portScanDone, earlier.findings);
    if (ports === "") return { skip: "The port scan found no open TCP ports to test" };
    const result = await scanOpenvas(scan.id, ip, ports);
    return "skip" in result ? result : { found: result.length, findings: result, note: ports ? "Open ports from the port scan" : "All IANA-assigned TCP ports" };
  },
  attack: async (scan) => (scan.attackOk ? zapStep(scan, "attack") : "skip"),
  // Private networks are scanned by the customer's own agent, never by this worker.
  agent: async () => "skip",
  // Nessus results are imported, never scanned here.
  nessus: async () => "skip",
  api: async (scan) => {
    const api = scan.attackOk ? await getTargetApi(scan.targetId) : undefined;
    if (!api) return "skip";
    const login = await loginFor(scan);
    const result = await scanApi(scan.host, api, login);
    return result === "skip" ? "skip" : { found: result.length, findings: result, note: withLogin(API_KIND_LABEL[api.kind], login) };
  },
};

const SKIP_NOTE: Readonly<Record<StepName, string>> = {
  subdomains: "Runs on the main domain only",
  email: "Runs on the main domain only",
  headers: "",
  zap: "No website answered",
  attack: "Needs a paid plan and your OK, or no website answered",
  api: "Needs a paid plan, your OK and an API set up on this target",
  ports: "",
  ssl: "",
  nuclei: "",
  openvas: "Needs a paid plan",
  agent: "Runs on private networks through an internal agent",
  nessus: "Imported from Nessus, not scanned here",
};

async function saveSteps(scanId: string, steps: readonly ScanStep[]): Promise<void> {
  await sql`update scans set steps = ${sql.json(steps as unknown as Parameters<typeof sql.json>[0])}, heartbeat_at = now() where id = ${scanId}`; // ScanStep is plain JSON data
}

/** Keeps a long step from looking stuck. A failed update is fine: the next one will try again. */
async function touch(scanId: string): Promise<void> {
  try {
    await sql`update scans set heartbeat_at = now() where id = ${scanId}`;
  } catch {
    // the database is briefly unreachable; the next beat retries
  }
}

async function runSteps(scan: ClaimedScan, ip: string): Promise<{ readonly steps: readonly ScanStep[]; readonly findings: readonly FindingInput[] }> {
  const names = stepsFor(scan.checks);
  const initial: readonly ScanStep[] = names.map((scanner) => ({ scanner, status: "pending" }));
  return names.reduce<Promise<{ readonly steps: readonly ScanStep[]; readonly findings: readonly FindingInput[] }>>(async (previous, scanner, index) => {
    const state = await previous;
    // Staff can stop a running scan. Skip what's left instead of scanning on.
    if (!(await stillRunning(scan.id))) return state;
    const withStep = (step: ScanStep): readonly ScanStep[] => state.steps.map((item, i) => (i === index ? step : item));
    await saveSteps(scan.id, withStep({ scanner, status: "running" }));
    const beat = setInterval(() => void touch(scan.id), HEARTBEAT_MS);
    try {
      const result = await STEPS[scanner](scan, ip, state);
      if (result === "skip" || "skip" in result) {
        const steps = withStep({ scanner, status: "skipped", note: (result === "skip" ? SKIP_NOTE[scanner] : result.skip) || undefined });
        await saveSteps(scan.id, steps);
        return { steps, findings: state.findings };
      }
      const steps = withStep({ scanner, status: "done", found: result.found, note: result.note });
      await saveSteps(scan.id, steps);
      return { steps, findings: [...state.findings, ...result.findings] };
    } catch (error) {
      log(`scan ${scan.id} ${scanner} failed: ${error instanceof Error ? error.message : String(error)}`);
      const steps = withStep({ scanner, status: "failed" });
      await saveSteps(scan.id, steps);
      return { steps, findings: state.findings };
    } finally {
      clearInterval(beat);
    }
  }, Promise.resolve({ steps: initial, findings: [] }));
}

async function runScan(scan: ClaimedScan): Promise<void> {
  log(`scan ${scan.id} start ${scan.host}`);
  if (scan.needsRecheck) {
    const method = await checkOwnership(scan.workspaceId, scan.host, scan.verifyToken);
    if (!method) {
      await sql`update targets set verify_lapsed = true where id = ${scan.targetId}`;
      await finish(scan.id, "failed", "We couldn't find your ownership proof anymore, so we stopped scanning. Add it back and check again.");
      return;
    }
    await sql`update targets set verify_checked_at = now(), verify_method = ${method} where id = ${scan.targetId}`;
  }
  const ips = await resolvePublic(scan.host).catch(() => [] as readonly string[]);
  if (!ips.length) {
    await finish(scan.id, "failed", "This host doesn't point to a public address we're allowed to scan.");
    return;
  }
  const { steps, findings } = await runSteps(scan, ips[0]);
  if (!(await stillRunning(scan.id))) {
    log(`scan ${scan.id} was stopped while running; results dropped`);
    return;
  }
  const saved = await saveFindings(scan, findings);
  const fixed = await autoFix(scan, steps);
  await applyRules(scan.workspaceId);
  await alert(scan, saved);
  await alertFixed(scan, fixed);
  await syncTickets(scan, saved, fixed);
  // The subdomain search doesn't touch the host, so it can't tell us the host was reachable.
  const hostSteps = steps.filter((step) => step.scanner !== "subdomains");
  const allFailed = (hostSteps.length ? hostSteps : steps).every((step) => step.status === "failed" || step.status === "skipped");
  await finish(scan.id, allFailed ? "failed" : "done", allFailed ? "None of the checks could finish. The host may be down." : null);
  log(`scan ${scan.id} done: ${findings.length} seen, ${fixed.length} fixed`);
}

// ---------- Loop ----------

async function tick(): Promise<boolean> {
  if (await paused()) return false;
  const scan = await claim();
  if (!scan) return false;
  await runScan(scan).catch(async (error: unknown) => {
    log(`scan ${scan.id} crashed: ${error instanceof Error ? error.stack : String(error)}`);
    await finish(scan.id, "failed", "Something went wrong on our side. We've logged it.");
  });
  return true;
}

/** Each lane takes one scan at a time. It reschedules itself with a timer so no promise chain builds up. */
async function lane(name: number): Promise<void> {
  const worked = await tick().catch((error: unknown) => {
    log(`lane ${name} error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void lane(name), worked ? 0 : IDLE_POLL_MS);
}

/** Removes OpenVAS tasks a stopped worker left behind. */
async function clearLeftovers(): Promise<void> {
  try {
    const count = await clearOpenvasLeftovers();
    if (count) log(`cleared ${count} old OpenVAS tasks`);
  } catch (error) {
    log(`OpenVAS cleanup skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Syncs connected Nessus accounts, one at a time, apart from the scan lanes. */
async function nessusLane(): Promise<void> {
  const worked = await syncNessus().catch((error: unknown) => {
    log(`nessus sync error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void nessusLane(), worked ? 0 : NESSUS_POLL_MS);
}

/** Keeps EPSS and CISA Known Exploited scores fresh for the CVEs in findings. */
async function cveLane(): Promise<void> {
  await refreshCveScores().then(
    (count) => (count ? log(`refreshed scores for ${count} CVEs`) : undefined),
    (error: unknown) => log(`CVE score refresh error: ${error instanceof Error ? error.message : String(error)}`),
  );
  setTimeout(() => void cveLane(), CVE_POLL_MS);
}

/** Makes PDF reports and sends scheduled ones, one at a time, apart from the scan lanes. */
async function reportLane(): Promise<void> {
  const worked = await reportTick().catch((error: unknown) => {
    log(`report lane error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void reportLane(), worked ? 0 : REPORT_POLL_MS);
}

/** Sends queued alerts. Runs apart from scans so a slow scan never holds up an alert. */
async function alertLane(): Promise<void> {
  const worked = await alertTick().catch((error: unknown) => {
    log(`alert lane error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void alertLane(), worked ? 0 : ALERT_POLL_MS);
}

/** Posts file scan results to callback URLs. */
async function fileLane(): Promise<void> {
  const worked = await fileCallbackTick().catch((error: unknown) => {
    log(`file lane error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void fileLane(), worked ? 0 : ALERT_POLL_MS);
}

/** Builds SOC 2 evidence packs, one at a time, apart from the scan lanes. */
async function evidenceLane(): Promise<void> {
  const worked = await evidenceTick().catch((error: unknown) => {
    log(`evidence lane error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void evidenceLane(), worked ? 0 : EVIDENCE_POLL_MS);
}

/** Works the ticket queue: Jira, Linear and GitHub calls, one job per link at a time. */
async function ticketLane(): Promise<void> {
  const worked = await ticketTick().catch((error: unknown) => {
    log(`ticket lane error: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  setTimeout(() => void ticketLane(), worked ? 0 : ALERT_POLL_MS);
}

const STATUS_EVERY_MS = 60_000;

/** Checks in for the admin panel once a minute. */
async function statusLane(): Promise<void> {
  await reportStatus(CONCURRENCY).catch((error: unknown) => log(`status error: ${error instanceof Error ? error.message : String(error)}`));
  setTimeout(() => void statusLane(), STATUS_EVERY_MS);
}

/** Slow chores: stuck and expired evidence packs, removed-target history past its keep time, old free tool results, and logins that ran out. Runs hourly. */
async function hourlyChores(): Promise<void> {
  await Promise.all([evidenceHousekeeping(), purgeArchivedTargets(), ticketHousekeeping(), purgeToolResults(), deleteExpiredSessions()]).catch((error: unknown) => log(`hourly chores error: ${error instanceof Error ? error.message : String(error)}`));
  setTimeout(() => void hourlyChores(), HOURLY_CHORES_MS);
}

async function housekeeping(): Promise<void> {
  await Promise.all([queueScheduled(), failStale(), fileHousekeeping(), badHashTick()]).catch((error: unknown) => log(`housekeeping error: ${error instanceof Error ? error.message : String(error)}`));
  setTimeout(() => void housekeeping(), IDLE_POLL_MS);
}

log(`worker starting with ${CONCURRENCY} lanes`);
void clearLeftovers();
void housekeeping();
void nessusLane();
void cveLane();
void reportLane();
void alertLane();
void fileLane();
void ticketLane();
void failInterruptedPacks().then(
  () => evidenceLane(),
  (error: unknown) => log(`evidence start-up error: ${error instanceof Error ? error.message : String(error)}`),
);
void hourlyChores();
void statusLane();
Array.from({ length: CONCURRENCY }, (_, index) => void lane(index));
