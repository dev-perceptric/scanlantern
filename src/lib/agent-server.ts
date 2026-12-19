// Server side of the agent API: checking an agent's token, handing it a job, and saving what it found.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AgentHello, AgentReport, DISCOVERY_PORTS, agentFindings, agentPorts, parseToken, type AgentJob } from "./agent";
import { clientIp, rateLimit } from "./auth";
import { sha256 } from "./crypto";
import { sql } from "./db";
import { planFor } from "./plans";
import { looksLikeId } from "./queries";
import { saveResults } from "./results";
import type { ScanStep } from "./scans";

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_TOO_MANY = 429;
const FAILED_PER_WINDOW = 30;
const FAILED_WINDOW_SECONDS = 600;
const MAX_REPORT_BYTES = 4_000_000;
/** How long the agent may spend on one network. It sends a heartbeat every minute meanwhile. */
const JOB_TIMEOUT_SECONDS = 2700;
export const POLL_SECONDS = 30;
const MAX_ERROR = 300;

export interface Agent {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
}

export const json = (body: unknown, status?: number): NextResponse => NextResponse.json(body, status ? { status } : undefined);
export const noJob = (): NextResponse => new NextResponse(null, { status: HTTP_NO_CONTENT });
export const notFound = (): NextResponse => json({ error: "No such job for this agent." }, HTTP_NOT_FOUND);

const sameHash = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Checks the agent's token. Notes when and from where it last called. Returns an error response when the token is wrong. */
export async function authAgent(request: Request): Promise<Agent | NextResponse> {
  const ip = await clientIp();
  const token = parseToken(request.headers.get("authorization"));
  const [row] = token && looksLikeId(token.agentId) // a malformed id would make Postgres throw
    ? await sql`select id, workspace_id, name, secret_hash from agents where id = ${token.agentId}`
    : [];
  if (!token || !row || !sameHash(String(row.secret_hash), sha256(token.secret))) {
    const allowed = await rateLimit(`agent-auth:${ip}`, FAILED_PER_WINDOW, FAILED_WINDOW_SECONDS);
    return json({ error: allowed ? "This agent token isn't valid. Make a new agent in ScanLantern and use its token." : "Too many bad tokens. Wait 10 minutes." }, allowed ? HTTP_UNAUTHORIZED : HTTP_TOO_MANY);
  }
  await sql`update agents set last_seen_at = now(), last_ip = ${ip} where id = ${row.id}`;
  return { id: String(row.id), workspaceId: String(row.workspace_id), name: String(row.name) };
}

/** Reads a JSON body up to a size limit. Undefined when it's too big or not JSON. */
async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_REPORT_BYTES) return undefined;
  try {
    return JSON.parse(text) as unknown; // checked by a zod schema next
  } catch {
    return undefined;
  }
}

export async function hello(agent: Agent, request: Request): Promise<NextResponse> {
  const parsed = AgentHello.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Bad hello." }, HTTP_BAD_REQUEST);
  const { version, hostname, os } = parsed.data;
  await sql`update agents set version = ${version}, hostname = ${hostname}, os = ${os} where id = ${agent.id}`;
  return json({ agentId: agent.id, name: agent.name, pollSeconds: POLL_SECONDS });
}

async function paused(): Promise<boolean> {
  const [row] = await sql`select value from app_settings where key = 'scans_paused'`;
  return row?.value === true;
}

const RUNNING: readonly ScanStep[] = [{ scanner: "agent", status: "running" }];

/** Hands the agent the oldest queued scan of one of its networks, or nothing. */
export async function nextJob(agent: Agent): Promise<NextResponse> {
  if (await paused()) return noJob();
  const [scan] = await sql`
    update scans set status = 'running', started_at = now(), heartbeat_at = now(), steps = ${sql.json(RUNNING as unknown as Parameters<typeof sql.json>[0])}
    where id = (
      select s.id from scans s join targets t on t.id = s.target_id join workspaces w on w.id = s.workspace_id
      where s.status = 'queued' and t.agent_id = ${agent.id} and t.paused_at is null and w.suspended_at is null
      order by s.created_at for update of s skip locked limit 1)
    returning id, target_id`; // ScanStep is plain JSON data
  if (!scan) return noJob();
  const [target] = await sql`select t.host, w.plan from targets t join workspaces w on w.id = t.workspace_id where t.id = ${scan.target_id}`;
  const job: AgentJob = {
    scanId: String(scan.id),
    network: String(target.host),
    discoveryPorts: DISCOVERY_PORTS,
    ports: agentPorts(planFor(String(target.plan)).ports),
    timeoutSeconds: JOB_TIMEOUT_SECONDS,
  };
  return json(job);
}

/** The running scan with this id, if it belongs to one of this agent's networks. */
async function runningScan(agent: Agent, scanId: string): Promise<{ readonly id: string; readonly targetId: string; readonly network: string } | undefined> {
  if (!looksLikeId(scanId)) return undefined; // Postgres would throw on a malformed uuid
  const [row] = await sql`
    select s.id, s.target_id, t.host from scans s join targets t on t.id = s.target_id
    where s.id = ${scanId} and s.status = 'running' and t.agent_id = ${agent.id}`;
  return row ? { id: String(row.id), targetId: String(row.target_id), network: String(row.host) } : undefined;
}

export async function heartbeat(agent: Agent, scanId: string): Promise<NextResponse> {
  const scan = await runningScan(agent, scanId);
  if (!scan) return notFound();
  await sql`update scans set heartbeat_at = now() where id = ${scan.id}`;
  return json({ ok: true });
}

/** Saves the agent's report as findings and closes the scan. */
export async function saveReport(agent: Agent, scanId: string, request: Request): Promise<NextResponse> {
  const scan = await runningScan(agent, scanId);
  if (!scan) return notFound();
  const body = await readJson(request);
  if (body === undefined) return json({ error: "The report is too big or isn't JSON." }, HTTP_TOO_LARGE);
  const parsed = AgentReport.safeParse(body);
  if (!parsed.success) return json({ error: "The report doesn't have the right shape." }, HTTP_BAD_REQUEST);
  const { hosts, error } = parsed.data;
  const ref = { id: scan.id, workspaceId: agent.workspaceId, targetId: scan.targetId, host: scan.network };
  if (error && !hosts.length) {
    const steps: readonly ScanStep[] = [{ scanner: "agent", status: "failed", note: error.slice(0, MAX_ERROR) }];
    await sql`update scans set steps = ${sql.json(steps as unknown as Parameters<typeof sql.json>[0])} where id = ${scan.id}`; // plain JSON data
    await saveResults(ref, steps, [], `The agent couldn't finish: ${error.slice(0, MAX_ERROR)}`);
    return json({ ok: true, findings: 0 });
  }
  const findings = agentFindings(scan.network, hosts);
  const devices = `${hosts.length} device${hosts.length === 1 ? "" : "s"}`;
  const steps: readonly ScanStep[] = [{ scanner: "agent", status: "done", found: findings.length, note: `${devices}, scanned by ${agent.name}` }];
  await sql`update scans set steps = ${sql.json(steps as unknown as Parameters<typeof sql.json>[0])} where id = ${scan.id}`; // plain JSON data
  await saveResults(ref, steps, findings, null);
  return json({ ok: true, findings: findings.length });
}
