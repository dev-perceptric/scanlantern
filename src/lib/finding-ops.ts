// Changes people make to a finding, shared by the web app and the phone app.
import { sql } from "./db";
import { STATUS_LABEL, isStatus } from "./findings";
import { looksLikeId } from "./queries";
import { applyRules } from "./risk";
import { queueFindingComment } from "./tickets";

export const MAX_NOTE = 1000;
export const HELD_BY_RULE_TEXT = "A risk rule accepted this finding. Remove or narrow the rule on the Risk rules page to open it again.";

const cleanNote = (note: string): string => note.trim().slice(0, MAX_NOTE);

export type FindingChange = { readonly ok: true } | { readonly ok: false; readonly reason: "bad_status" | "not_found" | "held_by_rule" };

interface StatusInput {
  readonly workspaceId: string;
  readonly userId: string;
  readonly findingId: string;
  readonly status: string;
  readonly note: string;
}

/** Sets a finding to open, accepted or false positive. Only a scan can mark one fixed. */
export async function changeFindingStatus({ workspaceId, userId, findingId, status, note: rawNote }: StatusInput): Promise<FindingChange> {
  if (!looksLikeId(findingId)) return { ok: false, reason: "not_found" };
  if (!isStatus(status) || status === "fixed") return { ok: false, reason: "bad_status" };
  const note = cleanNote(rawNote);
  const [before] = await sql`
    select f.status, r.action as rule_action from findings f left join risk_rules r on r.id = f.rule_id
    where f.id = ${findingId} and f.workspace_id = ${workspaceId}`;
  if (!before) return { ok: false, reason: "not_found" };
  const heldByAccept = before.rule_action === "accept";
  if (heldByAccept && status === "open") return { ok: false, reason: "held_by_rule" };
  await sql.begin(async (tx) => {
    await (heldByAccept
      ? tx`update findings set status = ${status}, fixed_at = null, rule_id = null, severity = scanner_severity where id = ${findingId}`
      : tx`update findings set status = ${status}, fixed_at = null where id = ${findingId}`);
    await tx`insert into finding_events (finding_id, user_id, kind, from_status, to_status, note) values (${findingId}, ${userId}, 'status', ${before.status}, ${status}, ${note || null})`;
  });
  await queueFindingComment(findingId, `Marked as ${STATUS_LABEL[status].toLowerCase()} in ScanLantern${note ? `: ${note}` : "."}`);
  await applyRules(workspaceId);
  return { ok: true };
}

interface CommentInput {
  readonly workspaceId: string;
  readonly userId: string;
  readonly findingId: string;
  readonly note: string;
}

/** Saves a comment. False when the finding isn't in this workspace. An empty note is skipped. */
export async function commentOnFinding({ workspaceId, userId, findingId, note: rawNote }: CommentInput): Promise<boolean> {
  if (!looksLikeId(findingId)) return false;
  const note = cleanNote(rawNote);
  const [finding] = await sql`select 1 from findings where id = ${findingId} and workspace_id = ${workspaceId}`;
  if (finding && note) await sql`insert into finding_events (finding_id, user_id, kind, note) values (${findingId}, ${userId}, 'comment', ${note})`;
  return Boolean(finding);
}
