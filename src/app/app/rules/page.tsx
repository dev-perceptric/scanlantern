import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowDownUp, CalendarX, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, Field, SectionTitle, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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

function RuleCard({ rule, hosts, count, editable }: { readonly rule: RiskRule; readonly hosts: ReadonlyMap<string, string>; readonly count: number; readonly editable: boolean }): ReactNode {
  const expired = rule.expiresAt !== null && rule.expiresAt <= new Date();
  return (
    <li className={`p-5 ${panelClass}`}>
      <div className="flex flex-wrap items-center gap-2">
        {rule.action === "accept" ? (
          <span className="sl-chip sl-chip--low"><ShieldCheck aria-hidden="true" />Accept the risk</span>
        ) : (
          <span className="sl-chip sl-chip--lamp"><ArrowDownUp aria-hidden="true" />Set to {SEVERITY_LABEL[rule.newSeverity ?? "info"]}</span>
        )}
        {expired ? <span className="sl-chip"><CalendarX aria-hidden="true" />Ended</span> : null}
        <span className="ml-auto text-sm text-fg-4">{count} finding{count === 1 ? "" : "s"} now</span>
      </div>
      <p className="mt-3 font-semibold text-fg-1">{describeMatch(rule, hosts)}</p>
      <p className="mt-1 text-fg-2">“{rule.reason}”</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-4">
        <span>Made {timeAgo(rule.createdAt)}</span>
        <span>{rule.expiresAt ? `${expired ? "Ended" : "Ends"} ${rule.expiresAt.toISOString().slice(0, "yyyy-mm-dd".length)}` : "No end date"}</span>
        {editable ? (
          <form action={removeRule} className="ml-auto">
            <input type="hidden" name="ruleId" value={rule.id} />
            <button type="submit" className={buttonClass("ghost")}>
              <Trash2 aria-hidden="true" />
              Remove
            </button>
          </form>
        ) : null}
      </div>
    </li>
  );
}

function RuleForm({ title, targetId, targets, tags }: { readonly title: string; readonly targetId: string; readonly targets: readonly TargetRow[]; readonly tags: readonly string[] }): ReactNode {
  return (
    <form action={createRule} className={`space-y-4 p-5 ${panelClass}`}>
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
        <legend className="mb-2 text-sm font-semibold text-fg-2">Where</legend>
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
        <legend className="mb-2 text-sm font-semibold text-fg-2">Do this</legend>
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
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Make rule
      </button>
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
        Accept a known risk or change its severity once, and every scan follows the rule. Each rule keeps its reason for your auditors.
      </PageTitle>
      <Flash error={param(query.error)} ok={ok} />
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <section>
          <SectionTitle icon={PAGE_ICON.rules}>Your rules</SectionTitle>
          {rules.length ? (
            <ul className="space-y-4">
              {rules.map((rule, index) => (
                <RuleCard key={rule.id} rule={rule} hosts={hosts} count={counts[index] ?? 0} editable={editable} />
              ))}
            </ul>
          ) : (
            <Empty title="No rules yet" icon={PAGE_ICON.rules}>
              <p>Make one when a finding is a risk you've chosen to live with, like an SSH port only your office can reach.</p>
            </Empty>
          )}
          {rules.length > 1 ? <p className="mt-4 text-sm text-fg-4">When two rules match the same finding, the older rule wins.</p> : null}
        </section>
        {editable ? (
          <section>
            <SectionTitle icon={Plus}>New rule</SectionTitle>
            <RuleForm title={param(query.title) ?? ""} targetId={looksLikeId(target) ? target : ""} targets={targets} tags={tags} />
          </section>
        ) : null}
      </div>
    </>
  );
}
