import { sql } from "./db";
import { SCANNERS, SCANNER_LABEL } from "./findings";
import type { Plan } from "./plans";

export type ScanTrigger = "manual" | "schedule" | "verify" | "rescan";

/** Every step of a scan, in the order the worker runs them. The subdomain search finds names and makes no findings. */
export const STEP_NAMES = ["subdomains", ...SCANNERS] as const;
export type StepName = (typeof STEP_NAMES)[number];

export const STEP_LABEL: Readonly<Record<StepName, string>> = { subdomains: "Subdomain search", ...SCANNER_LABEL };

/** What each scan does, for the New Scan cards and schedule forms. */
export interface ScanInfo {
  readonly tags: readonly string[];
  readonly text: string;
  readonly time: string;
}

export const SCAN_INFO: Readonly<Record<StepName, ScanInfo>> = {
  subdomains: { tags: ["Discovery"], text: "Finds names under your main domain in public certificate logs and DNS data, and flags new ones.", time: "1 to 3 minutes" },
  email: { tags: ["Email"], text: "Checks SPF and DMARC, which stop people from sending fake email from your domain.", time: "A few seconds" },
  headers: { tags: ["Websites"], text: "Checks that the site forces HTTPS and sends the security headers browsers use to block attacks.", time: "A few seconds" },
  zap: {
    tags: ["Websites", "OWASP"],
    text: "Crawls your site like a visitor and checks every page for weak cookies, outdated JavaScript libraries, leaks and missing protections. Uses OWASP ZAP in passive mode, so it doesn't send attacks.",
    time: "3 to 8 minutes",
  },
  ports: {
    tags: ["Servers", "Firewall"],
    text: "Finds open ports and names the software on each one. Free checks the 1,000 most used ports. Paid plans check all 65,535 TCP ports plus common UDP services.",
    time: "2 to 10 minutes",
  },
  ssl: { tags: ["Websites", "Servers"], text: "Checks the certificate, old protocols and weak ciphers.", time: "1 to 3 minutes" },
  nuclei: { tags: ["CVEs", "Websites", "Servers"], text: "Tests for thousands of known flaws, exposed admin pages and risky settings. Doesn't send attacks.", time: "3 to 10 minutes" },
  openvas: {
    tags: ["Servers", "CVEs", "Paid plans"],
    text: "Runs OpenVAS, the open-source network scanner, against the open ports the port scan found. Over 100,000 tests look for missing patches, outdated software and weak settings in servers and services. Uses safe checks only.",
    time: "15 to 90 minutes",
  },
  attack: {
    tags: ["Websites", "OWASP", "Paid plans"],
    text: "Crawls your site, then tries real attacks on every form and link it finds: SQL injection, cross-site scripting, path traversal, command injection and more. It may submit forms and fill your logs. Only run it on sites you own.",
    time: "10 to 30 minutes",
  },
  agent: {
    tags: ["Internal", "Agent", "Paid plans"],
    text: "Runs on your own internal agent. Finds devices on a private network, lists their open ports and flags risky services like Telnet, open Redis or an open Docker API.",
    time: "2 to 30 minutes",
  },
  nessus: {
    tags: ["Import", "Paid plans"],
    text: "Results from your own Nessus or Tenable scans, brought in from a .nessus file or a connected account. ScanLantern doesn't run Nessus itself.",
    time: "Depends on your Nessus scan",
  },
  api: {
    tags: ["APIs", "OWASP", "Paid plans"],
    text: "Reads your OpenAPI (Swagger) definition or GraphQL schema, calls every endpoint, then attacks each one. It may create, change or delete data, so point it at a test copy if you can. Set up the API on the target's page first.",
    time: "10 to 30 minutes",
  },
};

/** Scans that send attacks. They only run when picked by name, on a paid plan, with the owner's OK. They never join "all scans". */
export const OPT_IN_STEPS: readonly StepName[] = ["attack", "api"];

/** Scans that only run on private networks, through an internal agent. They never run on public targets. */
export const AGENT_STEPS: readonly StepName[] = ["agent"];

/** Results brought in from another scanner. The worker never runs these. */
export const IMPORT_STEPS: readonly StepName[] = ["nessus"];

/** Scans you can pick for public targets, in run order. */
export const PICKABLE_STEPS: readonly StepName[] = STEP_NAMES.filter((name) => !AGENT_STEPS.includes(name) && !IMPORT_STEPS.includes(name));

/** True when the plan includes this scan. */
export function stepAllowed(name: StepName, plan: Plan): boolean {
  if (AGENT_STEPS.includes(name)) return plan.agents > 0;
  if (IMPORT_STEPS.includes(name)) return plan.nessus;
  if (OPT_IN_STEPS.includes(name)) return plan.attack;
  return name === "openvas" ? plan.openvas : true;
}

/** Every scan that "all scans" means, in run order. */
export const DEFAULT_STEPS: readonly StepName[] = PICKABLE_STEPS.filter((name) => !OPT_IN_STEPS.includes(name));

export const isStepName = (value: string): value is StepName => (STEP_NAMES as readonly string[]).includes(value);

/** True for a scan someone can pick for a public target. */
export const isPickable = (value: string): value is StepName => isStepName(value) && PICKABLE_STEPS.includes(value);

/** The steps a scan or schedule runs. Null or empty means all the default scans. */
export const stepsFor = (checks: readonly string[] | null): readonly StepName[] => {
  const picked = STEP_NAMES.filter((name) => checks?.includes(name));
  if (picked.some((name) => AGENT_STEPS.includes(name))) return AGENT_STEPS;
  return picked.length ? picked : DEFAULT_STEPS;
};

/** True when the steps hold every default scan and nothing else. Default scans the plan lacks may be missing. */
const isDefault = (steps: readonly StepName[], plan?: Plan): boolean => {
  const needed = DEFAULT_STEPS.filter((name) => !plan || stepAllowed(name, plan));
  return steps.every((name) => DEFAULT_STEPS.includes(name)) && needed.every((name) => steps.includes(name));
};

/** Stores a pick: null when it's exactly the default scans, so new default scans join old schedules on their own. */
export const storedChecks = (picked: readonly StepName[], plan?: Plan): readonly StepName[] | null =>
  isDefault(STEP_NAMES.filter((name) => picked.includes(name)), plan) ? null : picked;

/** True when the pick holds a scan that sends attacks, so it needs a paid plan and the owner's OK. */
export const wantsAttack = (checks: readonly string[] | null): boolean => stepsFor(checks).some((name) => OPT_IN_STEPS.includes(name));

/** "All scans", or the picked names when there are two or fewer, or a count. */
export function describeChecks(checks: readonly string[] | null): string {
  const steps = stepsFor(checks);
  if (isDefault(steps)) return "All scans";
  const extras = steps.filter((name) => OPT_IN_STEPS.includes(name));
  if (extras.length && isDefault(steps.filter((name) => !extras.includes(name)))) return `All scans, plus ${extras.map((name) => STEP_LABEL[name]).join(" and ")}`;
  const PLAIN_LIST = 2;
  return steps.length <= PLAIN_LIST ? steps.map((name) => STEP_LABEL[name]).join(" and ") : `${steps.length} of ${PICKABLE_STEPS.length} scans`;
}

export interface ScanStep {
  readonly scanner: string;
  readonly status: "pending" | "running" | "done" | "failed" | "skipped";
  readonly found?: number;
  readonly note?: string;
}

export const SUSPENDED_TEXT = "ScanLantern suspended this workspace, so scans can't run. Email support@scanlantern.com to sort it out.";

/** Why these targets can't be scanned now (a suspended workspace or a target staff paused), or undefined when they can. */
export async function scanBlock(workspaceId: string, targetIds: readonly string[]): Promise<string | undefined> {
  const [workspace] = await sql`select suspended_at from workspaces where id = ${workspaceId}`;
  if (workspace?.suspended_at) return SUSPENDED_TEXT;
  const [paused] = await sql`select host from targets where workspace_id = ${workspaceId} and id = any(${[...targetIds]}::uuid[]) and paused_at is not null limit 1`;
  return paused ? `ScanLantern paused scans of ${String(paused.host)}. Email support@scanlantern.com to sort it out.` : undefined;
}

/**
 * Puts a scan in the queue. The worker skips it while the workspace is suspended or the target is paused. If the target already has one queued or running, returns that one instead.
 * A private network (a target with an agent) always gets the agent scan, whatever was picked.
 */
export async function queueScan(workspaceId: string, targetId: string, userId: string | null, trigger: ScanTrigger, checks: readonly StepName[] | null = null): Promise<string> {
  const [created] = await sql`
    insert into scans (workspace_id, target_id, requested_by, trigger, checks)
    select ${workspaceId}, ${targetId}, ${userId}, ${trigger},
      case when t.agent_id is null then ${checks ? [...checks] : null}::text[] else ${[...AGENT_STEPS]}::text[] end
    from targets t where t.id = ${targetId}
    on conflict (target_id) where status in ('queued','running') do nothing
    returning id`;
  if (created) return String(created.id);
  const [active] = await sql`select id from scans where target_id = ${targetId} and status in ('queued','running')`;
  return String(active.id);
}
