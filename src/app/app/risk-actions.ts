"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, canEdit, requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { SEVERITIES } from "@/lib/findings";
import { looksLikeId } from "@/lib/queries";
import { MAX_TAG_LENGTH, applyRules, parseTags } from "@/lib/risk";

const MAX_REASON = 500;
const MAX_TITLE = 300;
const MAX_BULK = 500;
const MAX_RULE_DAYS = 730;
const DAY_MS = 86_400_000;

function fail(path: string, error: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ error }).toString()}`);
}

async function editor(path: string): Promise<{ readonly userId: string; readonly workspaceId: string }> {
  const { user, workspace } = await requireWorkspace();
  if (!canEdit(workspace)) fail(path, "Your role can only view this workspace.");
  return { userId: user.id, workspaceId: workspace.id };
}

/** Sets a target's tags. They show on all its findings and can scope rules. */
export async function saveTargetTags(form: FormData): Promise<void> {
  const targetId = String(form.get("targetId") ?? "");
  if (!looksLikeId(targetId)) redirect("/app/targets");
  const path = `/app/targets/${targetId}`;
  const { userId, workspaceId } = await editor(path);
  const tags = parseTags(String(form.get("tags") ?? ""));
  const [row] = await sql`update targets set tags = ${[...tags]} where id = ${targetId} and workspace_id = ${workspaceId} returning id`;
  if (!row) redirect("/app/targets");
  await applyRules(workspaceId);
  await audit(workspaceId, userId, "target.tags", { targetId, tags: [...tags] });
  revalidatePath(path);
  redirect(`${path}?ok=tags`);
}

/** Sets a finding's own tags. */
export async function saveFindingTags(form: FormData): Promise<void> {
  const findingId = String(form.get("findingId") ?? "");
  if (!looksLikeId(findingId)) redirect("/app/findings");
  const path = `/app/findings/${findingId}`;
  const { workspaceId } = await editor(path);
  const tags = parseTags(String(form.get("tags") ?? ""));
  const [row] = await sql`update findings set tags = ${[...tags]} where id = ${findingId} and workspace_id = ${workspaceId} returning id`;
  if (!row) redirect("/app/findings");
  await applyRules(workspaceId);
  revalidatePath(path);
  redirect(`${path}?ok=tags`);
}

const BULK_OK: Readonly<Record<string, string>> = { accept: "accepted", tag: "tagged" };

/** Accepts or tags the picked findings. "back" holds the list's filters so the person lands where they were. */
export async function bulkFindings(form: FormData): Promise<void> {
  const back = new URLSearchParams(String(form.get("back") ?? ""));
  ["error", "ok", "count"].forEach((key) => back.delete(key));
  const path = `/app/findings?${back.toString()}`;
  const { userId, workspaceId } = await editor(path);
  const ids = form.getAll("id").map(String).filter(looksLikeId).slice(0, MAX_BULK);
  if (!ids.length) fail(path, "Pick at least one finding first.");
  const op = String(form.get("op") ?? "");
  if (op === "accept") {
    const reason = String(form.get("reason") ?? "").trim().slice(0, MAX_REASON);
    if (!reason) fail(path, "Say why the risk is OK. Auditors read this.");
    const changed = await sql`
      update findings f set status = 'accepted'
      from (select id, status from findings where workspace_id = ${workspaceId} and id in ${sql(ids)} and status in ('open', 'false_positive')) old
      where f.id = old.id
      returning f.id, old.status as from_status`;
    await Promise.all(changed.map((row) => sql`insert into finding_events (finding_id, user_id, kind, from_status, to_status, note) values (${row.id}, ${userId}, 'status', ${row.from_status}, 'accepted', ${reason})`));
    await audit(workspaceId, userId, "findings.accept", { count: changed.length });
    back.set("count", String(changed.length));
  }
  if (op === "tag") {
    const [tag] = parseTags(String(form.get("tag") ?? ""));
    if (!tag) fail(path, `Type a tag of up to ${MAX_TAG_LENGTH} letters, numbers or spaces.`);
    const changed = await sql`
      update findings set tags = array_append(tags, ${tag})
      where workspace_id = ${workspaceId} and id in ${sql(ids)} and not exists (select 1 from unnest(tags) as t where lower(t) = lower(${tag}))
      returning id`;
    await applyRules(workspaceId);
    back.set("count", String(changed.length));
  }
  if (!BULK_OK[op]) fail(path, "Pick what to do with the findings.");
  back.set("ok", BULK_OK[op]);
  revalidatePath("/app/findings");
  redirect(`/app/findings?${back.toString()}`);
}

const optional = (value: FormDataEntryValue | null): string | undefined => {
  const text = String(value ?? "").trim();
  return text || undefined;
};

const RuleForm = z
  .object({
    matchTitle: z.string().max(MAX_TITLE).optional(),
    matchSeverity: z.enum(SEVERITIES).optional(),
    scope: z.enum(["all", "target", "tag"]),
    scopeTargetId: z.string().optional(),
    scopeTag: z.string().max(MAX_TAG_LENGTH).optional(),
    action: z.enum(["accept", "severity"]),
    newSeverity: z.enum(SEVERITIES).optional(),
    reason: z.string().trim().min(1).max(MAX_REASON),
    expires: z.iso.date().optional(),
  })
  .refine((rule) => rule.matchTitle || rule.matchSeverity, { message: "Say which findings the rule is for: a title, a severity, or both." })
  .refine((rule) => rule.scope !== "target" || (rule.scopeTargetId && looksLikeId(rule.scopeTargetId)), { message: "Pick the target." })
  .refine((rule) => rule.scope !== "tag" || rule.scopeTag, { message: "Pick the tag." })
  .refine((rule) => rule.action !== "severity" || rule.newSeverity, { message: "Pick the new severity." });

/** Makes a rule and applies it to today's findings. Later scans apply it too. */
export async function createRule(form: FormData): Promise<void> {
  const path = "/app/rules";
  const { userId, workspaceId } = await editor(path);
  const parsed = RuleForm.safeParse({
    matchTitle: optional(form.get("matchTitle")),
    matchSeverity: optional(form.get("matchSeverity")),
    scope: optional(form.get("scope")),
    scopeTargetId: optional(form.get("scopeTargetId")),
    scopeTag: optional(form.get("scopeTag")),
    action: optional(form.get("action")),
    newSeverity: optional(form.get("newSeverity")),
    reason: optional(form.get("reason")),
    expires: optional(form.get("expires")),
  });
  if (!parsed.success) fail(path, parsed.error.issues[0]?.message ?? "Check the rule and try again.");
  const rule = parsed.data;
  const expiresAt = rule.expires ? new Date(`${rule.expires}T23:59:59Z`) : null;
  if (expiresAt && (expiresAt.getTime() < Date.now() || expiresAt.getTime() > Date.now() + MAX_RULE_DAYS * DAY_MS)) fail(path, "Pick an end date in the next two years, or leave it empty.");
  if (rule.scope === "target") {
    const [target] = await sql`select 1 from targets where id = ${rule.scopeTargetId ?? ""} and workspace_id = ${workspaceId}`;
    if (!target) fail(path, "Pick one of your targets.");
  }
  const [tag] = rule.scope === "tag" ? parseTags(rule.scopeTag ?? "") : [];
  const [made] = await sql`
    insert into risk_rules (workspace_id, match_title, match_severity, scope, scope_target_id, scope_tag, action, new_severity, reason, expires_at, created_by)
    values (${workspaceId}, ${rule.matchTitle ?? null}, ${rule.matchSeverity ?? null}, ${rule.scope}, ${rule.scope === "target" ? (rule.scopeTargetId ?? null) : null},
            ${tag ?? null}, ${rule.action}, ${rule.action === "severity" ? (rule.newSeverity ?? null) : null}, ${rule.reason}, ${expiresAt}, ${userId})
    returning id`;
  const changed = await applyRules(workspaceId);
  await audit(workspaceId, userId, "rule.create", { ruleId: made.id, changed });
  revalidatePath(path);
  redirect(`${path}?ok=saved&count=${changed}`);
}

/** Removes a rule. Findings it accepted open again; findings it re-rated go back to the scanner's severity. */
export async function removeRule(form: FormData): Promise<void> {
  const path = "/app/rules";
  const { userId, workspaceId } = await editor(path);
  const ruleId = String(form.get("ruleId") ?? "");
  if (!looksLikeId(ruleId)) redirect(path);
  const [rule] = await sql`select id, reason from risk_rules where id = ${ruleId} and workspace_id = ${workspaceId}`;
  if (!rule) redirect(path);
  const released = await sql.begin(async (tx) => {
    const rows = await tx`
      update findings f set status = case when f.status = 'accepted' then 'open' else f.status end, severity = f.scanner_severity, rule_id = null
      from (select id, status from findings where rule_id = ${ruleId}) old
      where f.id = old.id
      returning f.id, old.status as from_status, f.status as to_status`;
    await Promise.all(
      rows
        .filter((row) => row.from_status !== row.to_status)
        .map((row) => tx`insert into finding_events (finding_id, user_id, kind, from_status, to_status, note) values (${row.id}, ${userId}, 'rule_released', ${row.from_status}, ${row.to_status}, 'The rule was removed.')`),
    );
    await tx`delete from risk_rules where id = ${ruleId}`;
    return rows.length;
  });
  await applyRules(workspaceId);
  await audit(workspaceId, userId, "rule.remove", { ruleId, released });
  revalidatePath(path);
  redirect(`${path}?ok=removed`);
}
