// Risk tools: tags, CVE ids, and risk rules that accept a risk or change its severity wherever they match.
import { sql } from "./db";
import { isSeverity, type Severity } from "./findings";
import { queueSeverityComment } from "./tickets";

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 32;
const MAX_CVES = 20;

const TAG_EXTRA = new Set([" ", "-", "_", ":", ".", "/", "&"]);
const isTagChar = (char: string): boolean => (char >= "a" && char <= "z") || (char >= "A" && char <= "Z") || (char >= "0" && char <= "9") || TAG_EXTRA.has(char);

/** Tags from a comma list: trimmed, inner spaces squeezed, odd characters dropped, no duplicates (case blind), at most MAX_TAGS. */
export function parseTags(input: string): readonly string[] {
  const cleaned = input
    .split(",")
    .map((tag) => [...tag].filter(isTagChar).join("").split(" ").filter(Boolean).join(" ").slice(0, MAX_TAG_LENGTH).trim())
    .filter(Boolean);
  return cleaned.filter((tag, index) => cleaned.findIndex((other) => other.toLowerCase() === tag.toLowerCase()) === index).slice(0, MAX_TAGS);
}

/** A finding's tags plus its target's, without repeats. */
export const allTags = (targetTags: readonly string[], findingTags: readonly string[]): readonly string[] => parseTags([...targetTags, ...findingTags].join(","));

const CVE_PREFIX = "CVE-";
const YEAR_DIGITS = 4;
const MIN_ID_DIGITS = 4;
const MAX_ID_DIGITS = 7;
const isDigits = (text: string): boolean => text.length > 0 && [...text].every((char) => char >= "0" && char <= "9");

/** Reads the CVE id that starts at index, like "CVE-2024-38476", or undefined. */
function cveAt(text: string, index: number): string | undefined {
  const year = text.slice(index + CVE_PREFIX.length, index + CVE_PREFIX.length + YEAR_DIGITS);
  const dash = index + CVE_PREFIX.length + YEAR_DIGITS;
  if (!isDigits(year) || text[dash] !== "-") return undefined;
  const rest = text.slice(dash + 1, dash + 1 + MAX_ID_DIGITS);
  const digits = [...rest].findIndex((char) => char < "0" || char > "9");
  const id = digits < 0 ? rest : rest.slice(0, digits);
  return id.length >= MIN_ID_DIGITS ? `${CVE_PREFIX}${year}-${id}` : undefined;
}

/** Every CVE id in some text, upper-cased, in order, without repeats. */
export function cvesIn(...texts: readonly string[]): readonly string[] {
  const found = texts.flatMap((text) => {
    const upper = text.toUpperCase();
    const parts = upper.split(CVE_PREFIX);
    const starts = parts.slice(0, -1).reduce<readonly number[]>((acc, part) => [...acc, (acc.at(-1) ?? -CVE_PREFIX.length) + CVE_PREFIX.length + part.length], []);
    return starts.map((start) => cveAt(upper, start)).filter((cve): cve is string => Boolean(cve));
  });
  return [...new Set(found)].slice(0, MAX_CVES);
}

// ---------- Rules ----------

export type RuleScope = "all" | "target" | "tag";
export type RuleAction = "accept" | "severity";

export interface RiskRule {
  readonly id: string;
  readonly matchTitle: string | null;
  readonly matchSeverity: Severity | null;
  readonly scope: RuleScope;
  readonly scopeTargetId: string | null;
  readonly scopeTag: string | null;
  readonly action: RuleAction;
  readonly newSeverity: Severity | null;
  readonly reason: string;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

/** What a rule needs to know about a finding. */
export interface RuleSubject {
  readonly title: string;
  readonly scannerSeverity: Severity;
  readonly targetId: string;
  readonly tags: readonly string[];
}

const sameTag = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function ruleMatches(rule: RiskRule, subject: RuleSubject, now: Date): boolean {
  if (rule.expiresAt && rule.expiresAt <= now) return false;
  if (rule.matchTitle !== null && rule.matchTitle !== subject.title) return false;
  if (rule.matchSeverity !== null && rule.matchSeverity !== subject.scannerSeverity) return false;
  if (rule.scope === "target") return rule.scopeTargetId === subject.targetId;
  if (rule.scope === "tag") return subject.tags.some((tag) => sameTag(tag, rule.scopeTag ?? ""));
  return true;
}

/** The oldest live rule that matches, so a newer rule never silently overrides one people already rely on. */
export const ruleFor = (rules: readonly RiskRule[], subject: RuleSubject, now: Date): RiskRule | undefined =>
  [...rules].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).find((rule) => ruleMatches(rule, subject, now));

/** A finding's state as rules leave it. */
export interface RuledState {
  readonly status: string;
  readonly severity: Severity;
  readonly ruleId: string | null;
}

/**
 * Where a finding should end up. Only open findings, or ones a rule already holds, are touched:
 * a person's own accept, false positive or fix always wins.
 */
export function ruledState(current: RuledState & { readonly scannerSeverity: Severity }, rule: RiskRule | undefined, held?: RiskRule): RuledState {
  const acceptedByRule = current.ruleId !== null && current.status === "accepted" && held?.action !== "severity";
  const released = { status: acceptedByRule ? "open" : current.status, severity: current.scannerSeverity, ruleId: null };
  if (!rule) return released;
  if (rule.action === "accept") return { status: "accepted", severity: current.scannerSeverity, ruleId: rule.id };
  return { status: released.status, severity: rule.newSeverity ?? current.scannerSeverity, ruleId: rule.id };
}

type Row = Record<string, unknown>;
const asDate = (value: unknown): Date | null => (value instanceof Date ? value : null);
const severityOrNull = (value: unknown): Severity | null => (typeof value === "string" && isSeverity(value) ? value : null);

export function toRule(row: Row): RiskRule {
  return {
    id: String(row.id),
    matchTitle: row.match_title === null ? null : String(row.match_title),
    matchSeverity: severityOrNull(row.match_severity),
    scope: row.scope === "target" || row.scope === "tag" ? row.scope : "all",
    scopeTargetId: row.scope_target_id === null ? null : String(row.scope_target_id),
    scopeTag: row.scope_tag === null ? null : String(row.scope_tag),
    action: row.action === "severity" ? "severity" : "accept",
    newSeverity: severityOrNull(row.new_severity),
    reason: String(row.reason),
    expiresAt: asDate(row.expires_at),
    createdAt: asDate(row.created_at) ?? new Date(),
  };
}

export async function listRules(workspaceId: string): Promise<readonly RiskRule[]> {
  return (await sql`select * from risk_rules where workspace_id = ${workspaceId} order by created_at`).map(toRule);
}

const EVENT_FOR: Readonly<Record<string, string>> = { accepted: "rule_accepted", open: "rule_released" };

/** Applies the workspace's rules to its open findings and to the ones rules hold. Returns how many findings changed. */
export async function applyRules(workspaceId: string): Promise<number> {
  const rules = await listRules(workspaceId);
  const rows = await sql`
    select f.id, f.title, f.status, f.severity, f.scanner_severity, f.rule_id, f.target_id, f.tags, t.tags as target_tags
    from findings f join targets t on t.id = f.target_id
    where f.workspace_id = ${workspaceId} and (f.status = 'open' or f.rule_id is not null)`;
  const now = new Date();
  const changes = rows
    .map((row) => {
      const scannerSeverity = severityOrNull(row.scanner_severity) ?? "info";
      const current = { status: String(row.status), severity: severityOrNull(row.severity) ?? scannerSeverity, ruleId: row.rule_id === null ? null : String(row.rule_id), scannerSeverity };
      const subject = { title: String(row.title), scannerSeverity, targetId: String(row.target_id), tags: allTags(row.target_tags as string[], row.tags as string[]) }; // text[] columns
      const held = rules.find((rule) => rule.id === current.ruleId);
      const next = ruledState(current, ruleFor(rules, subject, now), held);
      return { id: String(row.id), current, next };
    })
    .filter(({ current, next }) => current.status !== next.status || current.severity !== next.severity || current.ruleId !== next.ruleId);
  await Promise.all(
    changes.map(async ({ id, current, next }) => {
      await sql`update findings set status = ${next.status}, severity = ${next.severity}, rule_id = ${next.ruleId} where id = ${id}`;
      const reason = rules.find((item) => item.id === (next.ruleId ?? current.ruleId))?.reason ?? null;
      if (current.severity !== next.severity) await queueSeverityComment(id, current.severity, next.severity, reason);
      const kind = current.status === next.status ? "rule_severity" : EVENT_FOR[next.status];
      if (!kind) return;
      const rule = rules.find((item) => item.id === (next.ruleId ?? current.ruleId));
      await sql`insert into finding_events (finding_id, kind, from_status, to_status, note) values (${id}, ${kind}, ${current.status}, ${next.status}, ${rule?.reason ?? null})`;
    }),
  );
  return changes.length;
}

/** How many open or rule-held findings a rule would match right now. */
export async function ruleMatchCount(workspaceId: string, rule: RiskRule): Promise<number> {
  const rows = await sql`
    select f.title, f.scanner_severity, f.target_id, f.tags, t.tags as target_tags
    from findings f join targets t on t.id = f.target_id
    where f.workspace_id = ${workspaceId} and (f.status = 'open' or f.rule_id = ${rule.id})`;
  const now = new Date();
  return rows.filter((row) =>
    ruleMatches(rule, { title: String(row.title), scannerSeverity: severityOrNull(row.scanner_severity) ?? "info", targetId: String(row.target_id), tags: allTags(row.target_tags as string[], row.tags as string[]) }, now), // text[] columns
  ).length;
}
