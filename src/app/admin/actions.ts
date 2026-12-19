"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp, setViewAs } from "@/lib/auth";
import { ABUSE_LABEL, isAbuseStatus, isPlanId, requireAdmin, targetForHost } from "@/lib/admin";
import { applyPlanLimits } from "@/lib/billing";
import { sql } from "@/lib/db";
import { HostError, normalizeHost } from "@/lib/net";
import { sendResetLink } from "@/lib/reset";

const MAX_REASON = 500;
const MAX_NOTES = 4000;
const MAX_REPORTER = 200;
const STOPPED = "Stopped by ScanLantern.";

const Id = z.uuid();

function back(path: string, kind: "ok" | "error", message: string): never {
  redirect(`${path}?${new URLSearchParams({ [kind]: message }).toString()}`);
}

const text = (form: FormData, name: string, max: number): string => String(form.get(name) ?? "").trim().slice(0, max);

function idFrom(form: FormData, name: string, path: string): string {
  const parsed = Id.safeParse(String(form.get(name) ?? ""));
  if (!parsed.success) back(path, "error", "That link is broken. Go back and try again.");
  return parsed.data;
}

/** Every staff action lands in the audit log, on the workspace it touched. */
async function staffAudit(workspaceId: string | null, userId: string, action: string, detail: Readonly<Record<string, unknown>>): Promise<void> {
  await sql`insert into audit_log (workspace_id, user_id, action, detail, ip) values (${workspaceId}, ${userId}, ${action}, ${sql.json({ ...detail })}, ${await clientIp()})`;
}

/** Stops queued and running scans. Running ones stop at their next step; the worker drops what they found. */
async function stopScans(where: "workspace" | "target", id: string): Promise<number> {
  const rows = where === "workspace"
    ? await sql`update scans set status = 'canceled', error = ${STOPPED}, finished_at = now() where workspace_id = ${id} and status in ('queued','running') returning id`
    : await sql`update scans set status = 'canceled', error = ${STOPPED}, finished_at = now() where target_id = ${id} and status in ('queued','running') returning id`;
  return rows.length;
}

const workspacePath = (id: string): string => `/admin/workspaces/${id}`;

// ---------- Workspaces ----------

export async function suspendWorkspace(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = idFrom(form, "workspaceId", "/admin/workspaces");
  const path = workspacePath(id);
  const reason = text(form, "reason", MAX_REASON);
  if (!reason) back(path, "error", "Write why. The customer sees this reason.");
  const [row] = await sql`update workspaces set suspended_at = now(), suspended_reason = ${reason} where id = ${id} and suspended_at is null returning name`;
  if (!row) back(path, "error", "This workspace is already suspended.");
  const stopped = await stopScans("workspace", id);
  await staffAudit(id, admin.id, "admin.suspend", { reason, stopped });
  back(path, "ok", `Suspended. ${stopped} scan${stopped === 1 ? "" : "s"} stopped.`);
}

export async function unsuspendWorkspace(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = idFrom(form, "workspaceId", "/admin/workspaces");
  await sql`update workspaces set suspended_at = null, suspended_reason = null where id = ${id}`;
  await staffAudit(id, admin.id, "admin.unsuspend", {});
  back(workspacePath(id), "ok", "Unsuspended. Scans can run again.");
}

/** Sets the plan by hand for a deal, or clears the override so Stripe owns the plan again. */
export async function setPlan(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = idFrom(form, "workspaceId", "/admin/workspaces");
  const path = workspacePath(id);
  const choice = String(form.get("plan") ?? "");
  const [before] = await sql`select plan, plan_override, parent_id from workspaces where id = ${id}`;
  if (!before) back("/admin/workspaces", "error", "That workspace is gone.");
  if (before.parent_id) back(path, "error", "A client workspace shares its MSP's plan. Change the plan on the MSP workspace.");
  if (choice === "stripe") {
    await sql`update workspaces set plan_override = null where id = ${id}`;
    await staffAudit(id, admin.id, "admin.plan_cleared", { plan: String(before.plan) });
    back(path, "ok", "Override cleared. Stripe sets the plan from the next change it sends.");
  }
  if (!isPlanId(choice)) back(path, "error", "Pick a plan.");
  await sql`update workspaces set plan = ${choice}, plan_override = ${choice} where id = ${id}`;
  await applyPlanLimits(id, choice);
  await staffAudit(id, admin.id, "admin.plan", { from: String(before.plan), to: choice });
  back(path, "ok", `Plan set by hand. Stripe can't change it until you clear the override.`);
}

/** Starts or stops viewing a workspace as its customers see it. Read-only, and every page view is logged. */
export async function viewAs(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = idFrom(form, "workspaceId", "/admin/workspaces");
  const [row] = await sql`select id from workspaces where id = ${id}`;
  if (!row) back("/admin/workspaces", "error", "That workspace is gone.");
  await setViewAs(id);
  await staffAudit(id, admin.id, "admin.view_start", {});
  redirect("/app");
}

export async function stopViewing(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const raw = String(form.get("workspaceId") ?? "");
  const id = Id.safeParse(raw).success ? raw : null;
  await setViewAs(null);
  await staffAudit(id, admin.id, "admin.view_stop", {});
  redirect(id ? workspacePath(id) : "/admin");
}

export async function sendPasswordReset(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const workspaceId = idFrom(form, "workspaceId", "/admin/workspaces");
  const userId = idFrom(form, "userId", workspacePath(workspaceId));
  const [user] = await sql`select u.email from users u join memberships m on m.user_id = u.id where u.id = ${userId} and m.workspace_id = ${workspaceId}`;
  if (!user) back(workspacePath(workspaceId), "error", "That person isn't in this workspace.");
  const sent = await sendResetLink(userId, String(user.email));
  await staffAudit(workspaceId, admin.id, "admin.reset_sent", { email: String(user.email), sent });
  back(workspacePath(workspaceId), sent ? "ok" : "error", sent ? `Reset link sent to ${String(user.email)}.` : "The email didn't send. Check the email settings.");
}

// ---------- Targets and scans ----------

export async function pauseTarget(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const targetId = idFrom(form, "targetId", "/admin/workspaces");
  const backTo = String(form.get("back") ?? "") === "abuse" ? "/admin/abuse" : null;
  const reason = text(form, "reason", MAX_REASON) || "Paused by ScanLantern staff.";
  const [target] = await sql`update targets set paused_at = now(), paused_reason = ${reason} where id = ${targetId} returning workspace_id, host`;
  if (!target) back(backTo ?? "/admin/workspaces", "error", "That target is gone.");
  const stopped = await stopScans("target", targetId);
  await staffAudit(String(target.workspace_id), admin.id, "admin.target_pause", { host: String(target.host), reason, stopped });
  back(backTo ?? workspacePath(String(target.workspace_id)), "ok", `Paused ${String(target.host)}.`);
}

export async function unpauseTarget(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const targetId = idFrom(form, "targetId", "/admin/workspaces");
  const [target] = await sql`update targets set paused_at = null, paused_reason = null where id = ${targetId} returning workspace_id, host`;
  if (!target) back("/admin/workspaces", "error", "That target is gone.");
  await staffAudit(String(target.workspace_id), admin.id, "admin.target_unpause", { host: String(target.host) });
  back(workspacePath(String(target.workspace_id)), "ok", `Unpaused ${String(target.host)}.`);
}

export async function cancelScan(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const scanId = idFrom(form, "scanId", "/admin/scans");
  const path = String(form.get("back") ?? "").startsWith("/admin") ? String(form.get("back")) : "/admin/scans";
  const [scan] = await sql`
    update scans set status = 'canceled', error = ${STOPPED}, finished_at = now()
    where id = ${scanId} and status in ('queued','running') returning workspace_id`;
  if (!scan) back(path, "error", "That scan already finished.");
  await staffAudit(String(scan.workspace_id), admin.id, "admin.scan_cancel", { scanId });
  back(path, "ok", "Scan stopped.");
}

/** Pauses or resumes every scan, for every customer. The worker and agents stop taking new scans while paused. */
export async function setScansPaused(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const paused = form.get("paused") === "true";
  await sql`update app_settings set value = ${sql.json(paused)} where key = 'scans_paused'`;
  await staffAudit(null, admin.id, paused ? "admin.scans_paused" : "admin.scans_resumed", {});
  back("/admin/system", "ok", paused ? "All scans paused. Running scans finish; new ones wait." : "Scans resumed.");
}

// ---------- Abuse ----------

export async function logAbuseReport(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const path = "/admin/abuse";
  const reporter = text(form, "reporter", MAX_REPORTER);
  const notes = text(form, "notes", MAX_NOTES);
  const host = ((): string => {
    try {
      return normalizeHost(String(form.get("host") ?? ""));
    } catch (error) {
      back(path, "error", error instanceof HostError ? error.message : "Enter the host the report is about.");
    }
  })();
  if (!reporter) back(path, "error", "Enter who sent the report.");
  const targetId = await targetForHost(host);
  const [row] = await sql`
    insert into abuse_reports (target_id, host, reporter, notes, created_by)
    values (${targetId}, ${host}, ${reporter}, ${notes}, ${admin.id}) returning id`;
  const [target] = targetId ? await sql`select workspace_id from targets where id = ${targetId}` : [];
  await staffAudit(target ? String(target.workspace_id) : null, admin.id, "admin.abuse_logged", { reportId: String(row.id), host, reporter });
  back(path, "ok", targetId ? `Logged. It matches a target on ${host}.` : `Logged. No target matches ${host}.`);
}

/** Moves a report along. "paused" also pauses its target and stops its scans. */
export async function setAbuseStatus(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const path = "/admin/abuse";
  const id = idFrom(form, "reportId", path);
  const status = String(form.get("status") ?? "");
  if (!isAbuseStatus(status)) back(path, "error", "Pick a status.");
  const [report] = await sql`update abuse_reports set status = ${status}, updated_at = now() where id = ${id} returning target_id, host`;
  if (!report) back(path, "error", "That report is gone.");
  const [target] = report.target_id ? await sql`select workspace_id from targets where id = ${report.target_id}` : [];
  if (status === "paused" && report.target_id) {
    await sql`update targets set paused_at = coalesce(paused_at, now()), paused_reason = coalesce(paused_reason, 'Paused after an abuse report.') where id = ${report.target_id}`;
    await stopScans("target", String(report.target_id));
  }
  await staffAudit(target ? String(target.workspace_id) : null, admin.id, "admin.abuse_status", { reportId: id, host: String(report.host), status });
  back(path, "ok", `Marked ${ABUSE_LABEL[status].toLowerCase()}.`);
}
