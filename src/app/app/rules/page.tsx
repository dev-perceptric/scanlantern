import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowDownUp, CalendarX, Clock, Filter, Gavel, Hash, MapPin, MessageSquareQuote, MoreHorizontal, Plus, ShieldCheck, Trash2, Zap } from "lucide-react";
import { Cell, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, Field, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { listTags, listTargets, looksLikeId, type TargetRow } from "@/lib/queries";
import { listRules, ruleMatchCount, type RiskRule } from "@/lib/risk";
import { createRule, removeRule } from "../risk-actions";

export const metadata: Metadata = { title: "Risk rules" };

const OK_TEXT: Readonly<Record<string, string>> = { removed: "Removed the rule. Findings it covered are back to how the scanner rated them." };

function describeMatch(rule: RiskRule, hosts: ReadonlyMap<string, string>): string {
  const what = rule.matchTitle ? `“${rule.matchTitle}”` : "Every finding";
  const rated = rule.matchSeverity ? ` rated ${SEVERITY_LABEL[rule.matchSeverity]}` : "";
  const where = {
    all: " on every target",
    target: ` on ${hosts.get(rule.scopeTargetId ?? "") ?? "a removed target"}`,
    tag: ` tagged ${rule.scopeTag ?? ""}`,
  }[rule.scope];
  return `${what}${rated}${where}`;
}

const COLUMNS: readonly Column[] = [
  { label: "Do this", icon: Gavel, width: "170px" },
  { label: "Matches", icon: Filter },
  { label: "Why", icon: MessageSquareQuote },
  { label: "Findings", icon: Hash, align: "right", width: "100px" },
  { label: "Ends", icon: CalendarX, width: "120px" },
  { label: "Made", icon: Clock, width: "110px" },
];
const ACTION_COLUMN: Column = { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" };

function RuleRow({ rule, hosts, count, editable }: { readonly rule: RiskRule; readonly hosts: ReadonlyMap<string, string>; readonly count: number; readonly editable: boolean }): ReactNode {
  const expired = rule.expiresAt !== null && rule.expiresAt <= new Date();
  return (
    <tr className={expired ? "opacity-70" : undefined}>
      <Cell>
        {rule.action === "accept" ? (
          <span className="sl-chip sl-chip--low"><ShieldCheck aria-hidden="true" />Accept the risk</span>
        ) : (
          <span className="sl-chip sl-chip--lamp"><ArrowDownUp aria-hidden="true" />Set to {SEVERITY_LABEL[rule.newSeverity ?? "info"]}</span>
        )}
      </Cell>
      <TitleCell icon={Filter}>{describeMatch(rule, hosts)}</TitleCell>
      <Cell>
        <span className="text-fg-2">“{rule.reason}”</span>
      </Cell>
      <Cell num>{count}</Cell>
      <Cell muted>
        {rule.expiresAt ? (
          <span className="inline-flex items-center gap-1.5">
            {expired ? <span className="sl-chip">Ended</span> : null}
            {rule.expiresAt.toISOString().slice(0, "yyyy-mm-dd".length)}
          </span>
        ) : (
          "Never"
        )}
      </Cell>
      <Cell muted>{timeAgo(rule.createdAt)}</Cell>
      {editable ? (
        <Cell align="right">
          <form action={removeRule}>
            <input type="hidden" name="ruleId" value={rule.id} />
            <button type="submit" className={buttonClass("ghost")}>
              <Trash2 aria-hidden="true" />
              Remove
            </button>
          </form>
        </Cell>
      ) : null}
    </tr>
  );
}

function RuleForm({ title, targetId, targets, tags }: { readonly title: string; readonly targetId: string; readonly targets: readonly TargetRow[]; readonly tags: readonly string[] }): ReactNode {
  return (
    <form action={createRule} className={`grid gap-5 p-5 md:grid-cols-2 ${panelClass}`}>
      <Field label="Finding title" hint="Exact title, as on the Findings page. Leave empty to match by severity only.">
        <input name="matchTitle" defaultValue={title} maxLength={300} className={inputClass} />
      </Field>
      <Field label="Severity from the scanner">
        <select name="matchSeverity" defaultValue="" className={inputClass}>
          <option value="">Any</option>
          {SEVERITIES.map((severity) => (
            <option key={severity} value={severity}>{SEVERITY_LABEL[severity]}</option>
          ))}
        </select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-fg-2"><MapPin size={14} aria-hidden="true" className="text-fg-4" />Where</legend>
        <label className="flex items-center gap-2 text-fg-2">
          <input type="radio" name="scope" value="all" defaultChecked={!targetId} className="size-4" />
          Every target
        </label>
        <label className="flex flex-wrap items-center gap-2 text-fg-2">
          <input type="radio" name="scope" value="target" defaultChecked={Boolean(targetId)} className="size-4" />
          One target
          <select name="scopeTargetId" defaultValue={targetId} aria-label="Target" className={`${inputClass} !w-auto flex-1`}>
            {targets.map((target) => (
              <option key={target.id} value={target.id}>{target.host}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-2 text-fg-2">
          <input type="radio" name="scope" value="tag" className="size-4" />
          Tagged
          <input name="scopeTag" list="rule-tags" maxLength={32} placeholder="prod" aria-label="Tag" className={`${inputClass} !w-auto flex-1`} />
          <datalist id="rule-tags">
            {tags.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-fg-2"><Zap size={14} aria-hidden="true" className="text-fg-4" />Do this</legend>
        <label className="flex items-center gap-2 text-fg-2">
          <input type="radio" name="action" value="accept" defaultChecked className="size-4" />
          Accept the risk
        </label>
        <label className="flex flex-wrap items-center gap-2 text-fg-2">
          <input type="radio" name="action" value="severity" className="size-4" />
          Change severity to
          <select name="newSeverity" defaultValue="low" aria-label="New severity" className={`${inputClass} !w-auto flex-1`}>
            {SEVERITIES.map((severity) => (
              <option key={severity} value={severity}>{SEVERITY_LABEL[severity]}</option>
            ))}
          </select>
        </label>
      </fieldset>
      <Field label="Why" hint="Auditors read this. Say what makes the risk OK.">
        <textarea name="reason" required rows={3} maxLength={500} placeholder="Port 22 is only open to our office IP." className={inputClass} />
      </Field>
      <Field label="End date" hint="Optional. The rule stops and findings open again after this day.">
        <input type="date" name="expires" className={inputClass} />
      </Field>
      <div className="md:col-span-2">
        <button type="submit" className={buttonClass("primary")}>
          <Plus aria-hidden="true" />
          Make rule
        </button>
      </div>
    </form>
  );
}

export default async function RulesPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const query = await searchParams;
  const [rules, targets, tags] = await Promise.all([listRules(workspace.id), listTargets(workspace.id), listTags(workspace.id)]);
  const counts = await Promise.all(rules.map((rule) => ruleMatchCount(workspace.id, rule)));
  const hosts = new Map(targets.map((target) => [target.id, target.host]));
  const editable = canEdit(workspace);
  const count = Number(param(query.count) ?? "0");
  const ok = param(query.ok) === "saved" ? `Saved the rule. It changed ${count} finding${count === 1 ? "" : "s"} now and will cover later scans too.` : OK_TEXT[param(query.ok) ?? ""];
  const target = param(query.target) ?? "";
  return (
    <>
      <PageTitle title="Risk rules" icon={PAGE_ICON.rules}>
        Accept a known risk or change its severity once, and every scan follows the rule.
      </PageTitle>
      <Flash error={param(query.error)} ok={ok} />
      <Section icon={PAGE_ICON.rules} title="Your rules" meta={rules.length > 1 ? "When two rules match, the older one wins" : undefined}>
        {rules.length ? (
          <Sheet columns={editable ? [...COLUMNS, ACTION_COLUMN] : COLUMNS} label="Risk rules" minWidth="900px">
            {rules.map((rule, index) => (
              <RuleRow key={rule.id} rule={rule} hosts={hosts} count={counts[index] ?? 0} editable={editable} />
            ))}
          </Sheet>
        ) : (
          <Empty title="No rules yet" icon={PAGE_ICON.rules}>
            <p>Make one when a finding is a risk you&apos;ve chosen to live with, like an SSH port only your office can reach.</p>
          </Empty>
        )}
      </Section>
      {editable ? (
        <div className="mt-8">
          <Section icon={Plus} title="New rule" meta="Auditors see the reason">
            <RuleForm title={param(query.title) ?? ""} targetId={looksLikeId(target) ? target : ""} targets={targets} tags={tags} />
          </Section>
        </div>
      ) : null}
    </>
  );
}
