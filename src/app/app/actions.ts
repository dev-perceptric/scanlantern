"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as OTPAuth from "otpauth";
import { sql } from "@/lib/db";
import { audit, canEdit, clientIp, rateLimit, requireUser, requireWorkspace } from "@/lib/auth";
import { MAX_API_FILE_BYTES, checkApiSetup } from "@/lib/api";
import { agentToken, parseNetwork } from "@/lib/agent";
import { encrypt, randomToken, sha256 } from "@/lib/crypto";
import { codeMatches } from "@/lib/totp";
import { isStatus } from "@/lib/findings";
import { HostError, normalizeHost, resolvePublic } from "@/lib/net";
import { SCHEDULE_LABEL, isSchedule, planFor } from "@/lib/plans";
import { checkLogin } from "@/lib/login";
import { getTargetLogin, looksLikeId, saveLogin } from "@/lib/queries";
import { STEP_LABEL, isPickable, queueScan, stepAllowed, storedChecks, wantsAttack, type StepName } from "@/lib/scans";
import { checkRule, type ScheduleRule } from "@/lib/schedule";
import { checkOwnership, viaParent } from "@/lib/verify";

const MANUAL_SCANS_PER_HOUR = 10;
const VERIFY_CHECKS_PER_HOUR = 30;
const HOUR_SECONDS = 3600;
const MAX_NOTE = 1000;
const TOTP_SECRET_BYTES = 20;
const TIME_LENGTH = 5;
const MAX_SCHEDULE_TARGETS = 500;

function fail(path: string, error: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ error }).toString()}`);
}

async function editableWorkspace(path: string): Promise<{ readonly userId: string; readonly workspaceId: string; readonly plan: string }> {
  const { user, workspace } = await requireWorkspace();
  if (!canEdit(workspace)) fail(path, "Your role can only view this workspace.");
  return { userId: user.id, workspaceId: workspace.id, plan: workspace.plan };
}

async function ownTarget(workspaceId: string, targetId: string): Promise<{ readonly id: string; readonly host: string; readonly verify_token: string; readonly verified_at: Date | null }> {
  if (!looksLikeId(targetId)) redirect("/app/targets");
  const [target] = await sql`select id, host, verify_token, verified_at from targets where id = ${targetId} and workspace_id = ${workspaceId}`;
  if (!target) redirect("/app/targets");
  return { id: target.id, host: target.host, verify_token: target.verify_token, verified_at: target.verified_at };
}

export async function addTarget(form: FormData): Promise<void> {
  const path = "/app/targets/new";
  const { userId, workspaceId, plan } = await editableWorkspace(path);
  if (form.get("consent") !== "yes") fail(path, "Please confirm you own this target or have written permission to test it.");
  const raw = String(form.get("host") ?? "");
  const host = await (async (): Promise<string> => {
    try {
      const clean = normalizeHost(raw);
      await resolvePublic(clean);
      return clean;
    } catch (error) {
      return fail(`${path}?${new URLSearchParams({ host: raw }).toString()}`, error instanceof HostError ? error.message : "We couldn't find that host. Check the spelling.");
    }
  })();
  const id = await createTarget({ workspaceId, userId, plan, host, path, source: "form" });
  redirect(`/app/targets/${id}`);
}

interface NewTarget {
  readonly workspaceId: string;
  readonly userId: string;
  readonly plan: string;
  readonly host: string;
  /** Where to send the person if adding fails. */
  readonly path: string;
  readonly source: "form" | "subdomains";
}

/** Adds a target within the plan limit. If its main domain is verified, it is verified too and its first scan starts. */
async function createTarget(input: NewTarget): Promise<string> {
  const { workspaceId, userId, plan, host, path } = input;
  const limit = planFor(plan).maxTargets;
  const [{ count }] = await sql`select count(*)::int as count from targets where workspace_id = ${workspaceId}`;
  if (count >= limit) fail(path, `Your plan allows ${limit} target${limit === 1 ? "" : "s"}. Remove one or upgrade.`);
  const [target] = await sql`
    insert into targets (workspace_id, host, verify_token, consent_at, consent_ip, consent_user_id)
    values (${workspaceId}, ${host}, ${randomToken()}, now(), ${await clientIp()}, ${userId})
    on conflict (workspace_id, host) do nothing
    returning id`;
  if (!target) fail(path, "That target is already in your workspace.");
  await audit(workspaceId, userId, "target.add", { host, source: input.source });
  if (await viaParent(workspaceId, host)) {
    await sql`update targets set verified_at = now(), verify_method = 'parent', verify_checked_at = now() where id = ${target.id}`;
    await queueScan(workspaceId, target.id, userId, "verify");
  }
  return String(target.id);
}

/** Turns a found subdomain into a target. Its verified main domain covers it, so it is scanned right away. */
export async function addSubdomain(form: FormData): Promise<void> {
  const { userId, workspaceId, plan } = await editableWorkspace("/app/targets");
  const subdomainId = String(form.get("subdomainId"));
  if (!looksLikeId(subdomainId)) redirect("/app/targets");
  const [found] = await sql`select host, target_id from subdomains where id = ${subdomainId} and workspace_id = ${workspaceId}`;
  if (!found) redirect("/app/targets");
  const path = `/app/targets/${found.target_id}`;
  const host = await (async (): Promise<string> => {
    try {
      const clean = normalizeHost(String(found.host));
      await resolvePublic(clean);
      return clean;
    } catch (error) {
      return fail(path, error instanceof HostError ? error.message : "We couldn't look up that subdomain. Try again later.");
    }
  })();
  const id = await createTarget({ workspaceId, userId, plan, host, path, source: "subdomains" });
  redirect(`/app/targets/${id}?ok=added`);
}

export async function verifyTarget(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  const path = `/app/targets/${target.id}`;
  if (!(await rateLimit(`verify:${workspaceId}`, VERIFY_CHECKS_PER_HOUR, HOUR_SECONDS))) fail(path, "Too many checks. Wait a bit and try again.");
  const method = await checkOwnership(workspaceId, target.host, target.verify_token);
  if (!method) fail(path, "We couldn't find your proof yet. DNS changes can take a few minutes to show up. Try again soon.");
  await sql`update targets set verified_at = now(), verify_method = ${method}, verify_checked_at = now(), verify_lapsed = false where id = ${target.id}`;
  await audit(workspaceId, userId, "target.verified", { host: target.host, method });
  await queueScan(workspaceId, target.id, userId, "verify");
  revalidatePath(path);
  redirect(`${path}?ok=verified`);
}

export async function scanNow(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  const path = `/app/targets/${target.id}`;
  if (!target.verified_at) fail(path, "Prove you own this target before scanning it.");
  if (!(await rateLimit(`scan:${workspaceId}`, MANUAL_SCANS_PER_HOUR, HOUR_SECONDS))) fail(path, "You've started a lot of scans this hour. Try again later.");
  const trigger = form.get("trigger") === "rescan" ? "rescan" : "manual";
  const scanId = await queueScan(workspaceId, target.id, userId, trigger);
  await audit(workspaceId, userId, "scan.start", { host: target.host, trigger });
  redirect(`/app/scans/${scanId}`);
}

interface ScheduleChoice {
  readonly rule: ScheduleRule;
  readonly next: Date | null;
}

/** Reads and checks the schedule fields. "Off" needs no start or zone: the old ones are kept for next time. */
function readSchedule(form: FormData, planId: string, path: string): ScheduleChoice {
  const schedule = String(form.get("schedule"));
  if (!isSchedule(schedule)) return fail(path, "Pick how often to scan.");
  const plan = planFor(planId);
  if (!plan.schedules.includes(schedule)) fail(path, `The ${plan.name} plan can't scan ${SCHEDULE_LABEL[schedule].toLowerCase()}. Upgrade to scan more often.`);
  const timeZone = String(form.get("timeZone") ?? "");
  const start = `${String(form.get("startDate") ?? "")}T${String(form.get("startTime") ?? "").slice(0, TIME_LENGTH)}`;
  if (schedule === "off") return { rule: { schedule, start, timeZone }, next: null };
  const checked = checkRule({ schedule, start, timeZone });
  if (!checked.ok) return fail(path, checked.error);
  return { rule: { schedule, start, timeZone }, next: checked.next };
}

/** The scans checked on a form. Null means the default scans. Paid scans need a paid plan; attack and API scans also need a ticked consent box. */
function readChecks(form: FormData, path: string, planId: string): readonly StepName[] | null {
  const picked = form.getAll("checks").map(String).filter(isPickable);
  if (!picked.length) fail(path, "Pick at least one scan.");
  const plan = planFor(planId);
  const lockedPick = picked.find((name) => !stepAllowed(name, plan));
  if (lockedPick) fail(path, `The ${STEP_LABEL[lockedPick]} comes with paid plans. Upgrade to use it.`);
  if (wantsAttack(picked) && form.get("attackOk") !== "yes") fail(path, "Tick the box to confirm you own these sites and accept attack traffic.");
  return storedChecks(picked, plan);
}

/** Records who agreed to attack scans on these targets. The worker checks this before it attacks. */
async function noteAttackConsent(targetIds: readonly string[], userId: string, checks: readonly StepName[] | null): Promise<void> {
  if (!wantsAttack(checks)) return;
  await sql`update targets set attack_ok_at = now(), attack_ok_by = ${userId} where id = any(${[...targetIds]}::uuid[])`;
}

const pickedTargets = (form: FormData): string[] => [...new Set(form.getAll("targetId").map(String).filter(looksLikeId))].slice(0, MAX_SCHEDULE_TARGETS);

async function saveSchedule(workspaceId: string, targetIds: readonly string[], choice: ScheduleChoice, checks: readonly StepName[] | null): Promise<void> {
  const ids = [...targetIds];
  const { rule, next } = choice;
  if (rule.schedule === "off") {
    await sql`update targets set schedule = 'off', next_run_at = null where workspace_id = ${workspaceId} and id = any(${ids}::uuid[])`;
    return;
  }
  await sql`
    update targets set schedule = ${rule.schedule}, schedule_start = ${rule.start}, schedule_tz = ${rule.timeZone}, next_run_at = ${next},
      schedule_checks = ${checks ? [...checks] : null}::text[]
    where workspace_id = ${workspaceId} and id = any(${ids}::uuid[])`;
  await sql`update workspaces set time_zone = ${rule.timeZone} where id = ${workspaceId}`;
}

export async function setSchedule(form: FormData): Promise<void> {
  const { userId, workspaceId, plan } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  const path = `/app/targets/${target.id}`;
  const choice = readSchedule(form, plan, path);
  const checks = readChecks(form, path, plan);
  await saveSchedule(workspaceId, [target.id], choice, checks);
  await noteAttackConsent([target.id], userId, checks);
  await audit(workspaceId, userId, "target.schedule", { host: target.host, ...choice.rule, checks });
  revalidatePath(path);
  redirect(`${path}?ok=schedule`);
}

/** Sets one schedule on every checked target. */
export async function setSchedules(form: FormData): Promise<void> {
  const path = "/app/schedules";
  const { userId, workspaceId, plan } = await editableWorkspace(path);
  const picked = pickedTargets(form);
  if (!picked.length) fail(path, "Check at least one target first.");
  const choice = readSchedule(form, plan, path);
  const checks = readChecks(form, path, plan);
  const owned = await sql`select id, host from targets where workspace_id = ${workspaceId} and id = any(${picked}::uuid[])`;
  if (!owned.length) fail(path, "Check at least one target first.");
  await saveSchedule(workspaceId, owned.map((row) => String(row.id)), choice, checks);
  await noteAttackConsent(owned.map((row) => String(row.id)), userId, checks);
  await audit(workspaceId, userId, "target.schedule", { hosts: owned.map((row) => String(row.host)), ...choice.rule, checks });
  revalidatePath(path);
  redirect(`${path}?${new URLSearchParams({ ok: "saved", count: String(owned.length) }).toString()}`);
}

/** The last step of New Scan: starts the picked scans on the picked targets now, or saves them as a schedule. */
export async function startScans(form: FormData): Promise<void> {
  const path = "/app/scans/new";
  const { userId, workspaceId, plan } = await editableWorkspace(path);
  const checks = readChecks(form, path, plan);
  const picked = pickedTargets(form);
  const targets = picked.length
    ? await sql`select id, host from targets where workspace_id = ${workspaceId} and id = any(${picked}::uuid[]) and verified_at is not null and not verify_lapsed`
    : [];
  if (!targets.length) fail(path, "Pick at least one verified target.");
  const ids = targets.map((row) => String(row.id));
  const hosts = targets.map((row) => String(row.host));
  await noteAttackConsent(ids, userId, checks);
  if (form.get("when") === "schedule") {
    const choice = readSchedule(form, plan, path);
    if (choice.rule.schedule === "off") fail(path, "Pick how often to scan.");
    await saveSchedule(workspaceId, ids, choice, checks);
    await audit(workspaceId, userId, "target.schedule", { hosts, ...choice.rule, checks });
    redirect(`/app/schedules?${new URLSearchParams({ ok: "saved", count: String(ids.length) }).toString()}`);
  }
  if (!(await rateLimit(`scan:${workspaceId}`, MANUAL_SCANS_PER_HOUR, HOUR_SECONDS))) fail(path, "You've started a lot of scans this hour. Try again later.");
  const scanIds = await Promise.all(ids.map((id) => queueScan(workspaceId, id, userId, "manual", checks)));
  await audit(workspaceId, userId, "scan.start", { hosts, trigger: "manual", checks });
  redirect(scanIds.length === 1 ? `/app/scans/${scanIds[0]}` : `/app/scans?${new URLSearchParams({ ok: "started", count: String(scanIds.length) }).toString()}`);
}

/** Reads an uploaded definition. Bigger files are refused before they're read. */
async function uploadedText(form: FormData, path: string): Promise<string> {
  const file = form.get("definitionFile");
  if (!(file instanceof File) || file.size === 0) return "";
  if (file.size > MAX_API_FILE_BYTES) fail(path, "The file is too big. The limit is 2 MB.");
  return file.text();
}

/** Saves the API the API scan imports. Every request it makes goes to an address on this target's host. */
export async function setApi(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  const path = `/app/targets/${target.id}`;
  const uploaded = await uploadedText(form, path);
  const [existing] = await sql`select definition_file from target_apis where target_id = ${target.id}`;
  const kept = form.get("keepFile") === "yes" && existing?.definition_file ? String(existing.definition_file) : "";
  const fileText = uploaded || kept;
  const checked = checkApiSetup(
    { kind: String(form.get("kind") ?? ""), definitionUrl: String(form.get("definitionUrl") ?? ""), fileText, baseUrl: String(form.get("baseUrl") ?? "") },
    target.host,
  );
  if (!checked.ok) return fail(path, checked.error);
  const { kind, definitionUrl, definitionFile, baseUrl } = checked.setup;
  await sql`
    insert into target_apis (target_id, kind, definition_url, definition_file, base_url, updated_by)
    values (${target.id}, ${kind}, ${definitionUrl}, ${definitionFile}, ${baseUrl}, ${userId})
    on conflict (target_id) do update set kind = excluded.kind, definition_url = excluded.definition_url, definition_file = excluded.definition_file,
      base_url = excluded.base_url, updated_by = excluded.updated_by, updated_at = now()`;
  await audit(workspaceId, userId, "target.api", { host: target.host, kind, definitionUrl, uploaded: Boolean(definitionFile), baseUrl });
  revalidatePath(path);
  redirect(`${path}?ok=api#api`);
}

export async function removeApi(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  await sql`delete from target_apis where target_id = ${target.id}`;
  await audit(workspaceId, userId, "target.api.remove", { host: target.host });
  redirect(`/app/targets/${target.id}?ok=api-removed#api`);
}

const formText = (form: FormData, name: string): string => String(form.get(name) ?? "");

/** Saves how scans log in. Blank secret fields keep the saved ones, so the page never shows them. */
export async function setLogin(form: FormData): Promise<void> {
  const { userId, workspaceId, plan } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, formText(form, "targetId"));
  const path = `/app/targets/${target.id}`;
  if (!planFor(plan).login) fail(path, "Login scans come with paid plans. Upgrade to use them.");
  const input = {
    method: formText(form, "method"),
    headersText: formText(form, "headers"),
    loginUrl: formText(form, "loginUrl"),
    userField: formText(form, "userField"),
    passField: formText(form, "passField"),
    username: formText(form, "username"),
    password: formText(form, "password"),
    loggedInText: formText(form, "loggedInText"),
  };
  const checked = checkLogin(input, target.host, await getTargetLogin(target.id));
  if (!checked.ok) return fail(path, checked.error);
  await saveLogin(target.id, checked.login, userId);
  const { method, loginUrl, username } = checked.login;
  await audit(workspaceId, userId, "target.login", { host: target.host, method, loginUrl, username, headers: checked.login.headers.map((header) => header.name) });
  revalidatePath(path);
  redirect(`${path}?ok=login#login`);
}

export async function removeLogin(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, formText(form, "targetId"));
  await sql`delete from target_logins where target_id = ${target.id}`;
  await audit(workspaceId, userId, "target.login.remove", { host: target.host });
  redirect(`/app/targets/${target.id}?ok=login-removed#login`);
}

export async function deleteTarget(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/targets");
  const target = await ownTarget(workspaceId, String(form.get("targetId")));
  await sql`delete from targets where id = ${target.id}`;
  await audit(workspaceId, userId, "target.delete", { host: target.host });
  redirect("/app/targets");
}

export async function setFindingStatus(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/findings");
  const id = String(form.get("findingId"));
  if (!looksLikeId(id)) redirect("/app/findings");
  const path = `/app/findings/${id}`;
  const status = String(form.get("status"));
  const note = String(form.get("note") ?? "").trim().slice(0, MAX_NOTE);
  if (!isStatus(status) || status === "fixed") fail(path, "Pick a status.");
  const [before] = await sql`select status from findings where id = ${id} and workspace_id = ${workspaceId}`;
  if (!before) redirect("/app/findings");
  await sql.begin(async (tx) => {
    await tx`update findings set status = ${status}, fixed_at = null where id = ${id}`;
    await tx`insert into finding_events (finding_id, user_id, kind, from_status, to_status, note) values (${id}, ${userId}, 'status', ${before.status}, ${status}, ${note || null})`;
  });
  revalidatePath(path);
  redirect(path);
}

export async function addComment(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editableWorkspace("/app/findings");
  const id = String(form.get("findingId"));
  if (!looksLikeId(id)) redirect("/app/findings");
  const note = String(form.get("note") ?? "").trim().slice(0, MAX_NOTE);
  const [finding] = await sql`select 1 from findings where id = ${id} and workspace_id = ${workspaceId}`;
  if (finding && note) await sql`insert into finding_events (finding_id, user_id, kind, note) values (${id}, ${userId}, 'comment', ${note})`;
  revalidatePath(`/app/findings/${id}`);
  redirect(`/app/findings/${id}`);
}

export async function saveSettings(form: FormData): Promise<void> {
  const path = "/app/settings";
  const { user, workspace } = await requireWorkspace();
  if (workspace.role !== "owner" && workspace.role !== "admin") fail(path, "Only owners and admins can change settings.");
  const name = String(form.get("name") ?? "").trim();
  const alertEmail = String(form.get("alertEmail") ?? "").trim().toLowerCase();
  if (!name) fail(path, "Workspace name can't be empty.");
  await sql`update workspaces set name = ${name}, alert_email = ${alertEmail || null} where id = ${workspace.id}`;
  await audit(workspace.id, user.id, "workspace.settings");
  revalidatePath(path);
  redirect(`${path}?ok=saved`);
}

export async function startTwoFactor(): Promise<void> {
  const user = await requireUser();
  const secret = new OTPAuth.Secret({ size: TOTP_SECRET_BYTES });
  await sql`update users set totp_secret = ${encrypt(secret.base32)}, totp_enabled = false where id = ${user.id}`;
  redirect("/app/settings?setup=2fa");
}

export async function confirmTwoFactor(form: FormData): Promise<void> {
  const user = await requireUser();
  const [row] = await sql`select totp_secret from users where id = ${user.id}`;
  if (!row?.totp_secret) redirect("/app/settings");
  if (!codeMatches(row.totp_secret, String(form.get("code") ?? ""))) fail("/app/settings?setup=2fa", "That code didn't work. Try the newest code in your app.");
  await sql`update users set totp_enabled = true where id = ${user.id}`;
  await audit(null, user.id, "user.2fa_on");
  redirect("/app/settings?ok=2fa");
}

export async function disableTwoFactor(): Promise<void> {
  const user = await requireUser();
  await sql`update users set totp_enabled = false, totp_secret = null where id = ${user.id}`;
  await audit(null, user.id, "user.2fa_off");
  redirect("/app/settings?ok=2fa_off");
}

// ---------- Internal agents ----------

/** What the Add agent form shows after it runs: the new token (once), or why it failed. */
export interface AgentCreated {
  readonly name?: string;
  readonly token?: string;
  readonly error?: string;
}

const MAX_AGENT_NAME = 60;

/** Makes an agent and returns its token. Only a hash of the secret is stored, so the token can't be shown again. */
export async function createAgent(_previous: AgentCreated, form: FormData): Promise<AgentCreated> {
  const { userId, workspaceId, plan } = await editableWorkspace("/app/agents");
  const limit = planFor(plan).agents;
  const name = String(form.get("name") ?? "").trim().slice(0, MAX_AGENT_NAME);
  if (!name) return { error: "Give the agent a name, like Office or Data center." };
  if (!limit) return { error: "Internal agents come with paid plans. Upgrade to use them." };
  const [{ count }] = await sql`select count(*)::int as count from agents where workspace_id = ${workspaceId}`;
  if (count >= limit) return { error: `Your plan allows ${limit} agent${limit === 1 ? "" : "s"}. Remove one or upgrade.` };
  const secret = randomToken();
  const [agent] = await sql`
    insert into agents (workspace_id, name, secret_hash, created_by) values (${workspaceId}, ${name}, ${sha256(secret)}, ${userId}) returning id`;
  await audit(workspaceId, userId, "agent.add", { name });
  revalidatePath("/app/agents");
  return { name, token: agentToken(String(agent.id), secret) };
}

/** Removes an agent. Its networks and their findings go with it. */
export async function removeAgent(form: FormData): Promise<void> {
  const path = "/app/agents";
  const { userId, workspaceId } = await editableWorkspace(path);
  const id = String(form.get("agentId") ?? "");
  if (!looksLikeId(id)) redirect(path);
  const [agent] = await sql`delete from agents where id = ${id} and workspace_id = ${workspaceId} returning name`;
  if (agent) await audit(workspaceId, userId, "agent.remove", { name: agent.name });
  revalidatePath(path);
  redirect(`${path}?ok=removed`);
}

/** Adds a private network for an agent to scan. The agent runs inside it, so no ownership proof is needed; its first scan starts now. */
export async function addNetwork(form: FormData): Promise<void> {
  const path = "/app/agents";
  const { userId, workspaceId, plan } = await editableWorkspace(path);
  if (form.get("consent") !== "yes") fail(path, "Please confirm you own this network or have written permission to scan it.");
  const agentId = String(form.get("agentId") ?? "");
  const [agent] = looksLikeId(agentId) ? await sql`select id, name from agents where id = ${agentId} and workspace_id = ${workspaceId}` : [];
  if (!agent) fail(path, "Pick an agent first.");
  const checked = parseNetwork(String(form.get("network") ?? ""));
  if (!checked.ok) return fail(path, checked.error);
  const limit = planFor(plan).maxTargets;
  const [{ count }] = await sql`select count(*)::int as count from targets where workspace_id = ${workspaceId}`;
  if (count >= limit) fail(path, `Your plan allows ${limit} target${limit === 1 ? "" : "s"}, and networks count as targets. Remove one or upgrade.`);
  const [target] = await sql`
    insert into targets (workspace_id, host, verify_token, verified_at, verify_method, verify_checked_at, consent_at, consent_ip, consent_user_id, agent_id)
    values (${workspaceId}, ${checked.network}, ${randomToken()}, now(), 'agent', now(), now(), ${await clientIp()}, ${userId}, ${agent.id})
    on conflict (workspace_id, host) do nothing
    returning id`;
  if (!target) fail(path, `${checked.network} is already in your workspace.`);
  await audit(workspaceId, userId, "target.add", { host: checked.network, source: "agent", agent: agent.name });
  await queueScan(workspaceId, String(target.id), userId, "verify");
  redirect(`/app/targets/${target.id}?ok=network`);
}
