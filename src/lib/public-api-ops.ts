// What the public API's write routes do: add a target, check ownership, start a scan. Same rules as the app.
import type { NextResponse } from "next/server";
import { audit, clientIp, rateLimit } from "./auth";
import { randomToken } from "./crypto";
import { sql } from "./db";
import { HostError, normalizeHost, resolvePublic } from "./net";
import { HTTP, apiError, type ApiCaller } from "./public-api";
import type { Plan } from "./plans";
import { OPT_IN_STEPS, STEP_LABEL, isPickable, queueScan, scanBlock, stepAllowed, storedChecks, type StepName } from "./scans";
import { familyTargetCount } from "./teams";
import { checkOwnership, viaParent } from "./verify";

const TARGETS_PER_HOUR = 30;
const SCANS_PER_HOUR = 10;
const VERIFY_PER_HOUR = 30;
const HOUR_SECONDS = 3600;

export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly response: NextResponse };
const success = <T>(value: T): Outcome<T> => ({ ok: true, value });
const refuse = <T>(status: number, code: string, message: string): Outcome<T> => ({ ok: false, response: apiError(status, code, message) });

/** Adds a target. The caller must confirm they own it or may test it, as in the app. */
export async function addTarget(caller: ApiCaller, body: Readonly<Record<string, unknown>>): Promise<Outcome<string>> {
  if (body.consent !== true) return refuse(HTTP.badRequest, "consent_required", "Send \"consent\": true to confirm you own this target or have written permission to test it.");
  const raw = typeof body.host === "string" ? body.host : "";
  if (!(await rateLimit(`api-target:${caller.workspaceId}`, TARGETS_PER_HOUR, HOUR_SECONDS))) return refuse(HTTP.tooMany, "rate_limited", `Up to ${TARGETS_PER_HOUR} new targets an hour.`);
  const host = await (async (): Promise<string | HostError> => {
    try {
      const clean = normalizeHost(raw);
      await resolvePublic(clean);
      return clean;
    } catch (error) {
      return error instanceof HostError ? error : new HostError("We couldn't find that host. Check the spelling.");
    }
  })();
  if (host instanceof HostError) return refuse(HTTP.badRequest, "bad_host", host.message);
  const limit = caller.plan.maxTargets;
  if ((await familyTargetCount(caller.workspaceId)) >= limit) return refuse(HTTP.forbidden, "target_limit", `Your plan allows ${limit} targets. Remove one or upgrade.`);
  const [target] = await sql`
    insert into targets (workspace_id, host, verify_token, consent_at, consent_ip, consent_user_id)
    values (${caller.workspaceId}, ${host}, ${randomToken()}, now(), ${await clientIp()}, ${caller.userId})
    on conflict (workspace_id, host) do nothing returning id`;
  if (!target) return refuse(HTTP.conflict, "exists", `${host} is already a target in this workspace.`);
  const id = String(target.id);
  await audit(caller.workspaceId, caller.userId, "target.add", { host, source: "api", key: caller.keyId });
  if (await viaParent(caller.workspaceId, host)) {
    await sql`update targets set verified_at = now(), verify_method = 'parent', verify_checked_at = now() where id = ${id}`;
    await queueScan(caller.workspaceId, id, caller.userId, "verify");
  }
  return success(id);
}

/** Looks for the DNS record or file. When found, the target is verified and its first scan starts. */
export async function verifyTarget(caller: ApiCaller, targetId: string): Promise<Outcome<boolean>> {
  const [target] = await sql`select id, host, verify_token, verified_at, verify_lapsed from targets where id = ${targetId} and workspace_id = ${caller.workspaceId} and agent_id is null`;
  if (!target) return refuse(HTTP.notFound, "not_found", "No public target with that id in this workspace.");
  if (target.verified_at && !target.verify_lapsed) return success(true);
  if (!(await rateLimit(`verify:${caller.workspaceId}`, VERIFY_PER_HOUR, HOUR_SECONDS))) return refuse(HTTP.tooMany, "rate_limited", "Too many ownership checks. Wait a bit and try again.");
  const method = await checkOwnership(caller.workspaceId, String(target.host), String(target.verify_token));
  if (!method) return success(false);
  await sql`update targets set verified_at = now(), verify_method = ${method}, verify_checked_at = now(), verify_lapsed = false where id = ${targetId}`;
  await audit(caller.workspaceId, caller.userId, "target.verified", { host: String(target.host), method, source: "api" });
  await queueScan(caller.workspaceId, targetId, caller.userId, "verify");
  return success(true);
}

/** Who starts a scan: an API key (with keyId), or a person in the phone app (without). */
export interface ScanCaller {
  readonly workspaceId: string;
  readonly userId: string | null;
  readonly plan: Plan;
  readonly keyId?: string;
  readonly ip?: string;
}

/** The scans to run, from an optional "checks" list. Attack scans need the owner's OK in the app, so the API can't start them. */
function checksFrom(caller: ScanCaller, value: unknown): Outcome<readonly StepName[] | null> {
  if (value === undefined || value === null) return success(null);
  const list = Array.isArray(value) ? value.map(String) : [];
  const bad = list.find((name) => !isPickable(name));
  if (!list.length || bad) return refuse(HTTP.badRequest, "bad_checks", `"checks" must be a list of scan names${bad ? `. "${bad}" isn't one` : ""}.`);
  const picked = list.filter(isPickable);
  const attack = picked.find((name) => OPT_IN_STEPS.includes(name));
  if (attack) return refuse(HTTP.forbidden, "attack_in_app", `The ${STEP_LABEL[attack]} sends attack traffic, so it can only be started in the app, where you confirm you accept that.`);
  const locked = picked.find((name) => !stepAllowed(name, caller.plan));
  if (locked) return refuse(HTTP.forbidden, "plan", `The ${STEP_LABEL[locked]} isn't in the ${caller.plan.name} plan.`);
  return success(storedChecks(picked, caller.plan));
}

/** Starts a scan of a verified target, or returns the one already queued or running. */
export async function startScan(caller: ScanCaller, targetId: string, body: Readonly<Record<string, unknown>>): Promise<Outcome<string>> {
  const [target] = await sql`select id, host, verified_at, verify_lapsed from targets where id = ${targetId} and workspace_id = ${caller.workspaceId}`;
  if (!target) return refuse(HTTP.notFound, "not_found", "No target with that id in this workspace.");
  if (!target.verified_at || target.verify_lapsed) return refuse(HTTP.conflict, "not_verified", caller.keyId ? "Prove you own this target first. See its verification field, then POST to /verify." : "Prove you own this target first. You can do that at scanlantern.com.");
  const checks = checksFrom(caller, body.checks);
  if (!checks.ok) return checks;
  const blocked = await scanBlock(caller.workspaceId, [targetId]);
  if (blocked) return refuse(HTTP.forbidden, "target_paused", blocked);
  const [active] = await sql`select id from scans where target_id = ${targetId} and status in ('queued','running')`;
  if (active) return refuse(HTTP.conflict, "scan_in_progress", `Scan ${String(active.id)} is already queued or running for this target. Wait for it to finish.`);
  if (!(await rateLimit(`scan:${caller.workspaceId}`, SCANS_PER_HOUR, HOUR_SECONDS))) return refuse(HTTP.tooMany, "rate_limited", `Up to ${SCANS_PER_HOUR} scans started by hand or ${caller.keyId ? "API" : "in the app"} an hour.`);
  const scanId = await queueScan(caller.workspaceId, targetId, caller.userId, "manual", checks.value);
  await audit(caller.workspaceId, caller.userId, "scan.start", { host: String(target.host), checks: checks.value, ...(caller.keyId ? { trigger: "api", key: caller.keyId } : { trigger: "app" }) }, caller.ip);
  return success(scanId);
}
