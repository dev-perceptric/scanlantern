import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, LockKeyhole, Mail, PanelsTopLeft, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { GradeBadge, SeverityBadge, buttonClass } from "@/components/ui";
import { GRADE_TEXT } from "@/lib/grade";
import { TOOL_IDS, TOOLS, type ToolId } from "@/lib/tools/catalog";
import type { Mark, ToolIssue, ToolResult } from "@/lib/tools/run";

export const TOOL_ICON: Readonly<Record<ToolId, LucideIcon>> = {
  "ssl-checker": LockKeyhole,
  "email-security": Mail,
  "security-headers": PanelsTopLeft,
};

const MARK_ICON: Readonly<Record<Mark, LucideIcon>> = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle, info: Info };
const MARK_CLASS: Readonly<Record<Mark, string>> = { pass: "text-[var(--ok)]", warn: "text-[var(--medium)]", fail: "text-[var(--critical)]", info: "text-fg-4" };
const MARK_LABEL: Readonly<Record<Mark, string>> = { pass: "Good", warn: "Worth a look", fail: "Problem", info: "Info" };

/** Links to every free tool, with the current one marked. */
export function ToolSwitch({ current }: { readonly current?: ToolId }): ReactNode {
  return (
    <nav aria-label="Free tools" className="flex flex-wrap gap-2">
      {TOOL_IDS.map((id) => {
        const Icon = TOOL_ICON[id];
        return (
          <Link key={id} href={`/tools/${id}`} aria-current={id === current ? "page" : undefined} className={`w-chip gap-2 ${id === current ? "!border-[var(--w-blue)] !text-[var(--w-blue)]" : ""}`}>
            <Icon size={14} aria-hidden="true" />
            {TOOLS[id].name}
          </Link>
        );
      })}
    </nav>
  );
}

export function ResultSummary({ result }: { readonly result: ToolResult }): ReactNode {
  return (
    <div className="flex items-center gap-5">
      {result.grade ? <GradeBadge grade={result.grade} size="lg" /> : null}
      <div className="min-w-0">
        <p className="sl-code break-all text-fg-1">{result.host}</p>
        <p className="title-3 mt-2 text-fg-1">{result.grade ? GRADE_TEXT[result.grade] : "We couldn't run this check."}</p>
        <p className="mt-1 text-sm text-fg-4">Checked {new Date(result.checkedAt).toUTCString()}</p>
      </div>
    </div>
  );
}

export function ResultTable({ result }: { readonly result: ToolResult }): ReactNode {
  return (
    <div className="sl-sheet-wrap">
      <table className="sl-table w-full text-left text-[14px]">
        <thead>
          <tr>
            <th scope="col" className="w-[38%]">Check</th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => {
            const Icon = MARK_ICON[row.mark];
            return (
              <tr key={row.label}>
                <td className="align-top">
                  <span className="flex items-start gap-2">
                    <Icon size={16} aria-label={MARK_LABEL[row.mark]} className={`mt-0.5 shrink-0 ${MARK_CLASS[row.mark]}`} />
                    <span className="font-medium text-fg-1">{row.label}</span>
                  </span>
                </td>
                <td className="break-all align-top font-mono text-[13px] text-fg-2">{row.value}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function IssueItem({ item }: { readonly item: ToolIssue }): ReactNode {
  const servers = Object.entries(item.by);
  return (
    <li className="py-5">
      <div className="flex flex-wrap items-start gap-3">
        <SeverityBadge severity={item.severity} />
        <p className="font-semibold text-fg-1">{item.title}</p>
      </div>
      <p className="mt-2 text-sm text-fg-3">{item.summary}</p>
      {item.steps.length ? (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-fg-2">
          {item.steps.map((step) => (
            <li key={step} className="break-words">{step}</li>
          ))}
        </ol>
      ) : null}
      {servers.length ? (
        <dl className="mt-3 space-y-2">
          {servers.map(([server, lines]) => (
            <div key={server}>
              <dt className="text-xs font-medium text-fg-4">{server}</dt>
              <dd>
                <code className="sl-command mt-1 block whitespace-pre-wrap break-all text-[13px]">{lines.join("\n")}</code>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}

export function IssueList({ issues }: { readonly issues: readonly ToolIssue[] }): ReactNode {
  if (!issues.length) return <p className="w-body">Nothing to fix. Every check passed.</p>;
  return (
    <ul className="divide-y divide-bg-6 border-y border-bg-6">
      {issues.map((item) => (
        <IssueItem key={item.title} item={item} />
      ))}
    </ul>
  );
}

/** The sign-up nudge under every result. */
export function ScanWeekly({ host }: { readonly host?: string }): ReactNode {
  return (
    <div className="flex flex-col gap-4 border border-[var(--w-rule)] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="w-h3">Scan this site every week.</p>
        <p className="w-small mt-1">A full scan adds open ports, known flaws, exposed files and subdomains, and emails you when something changes.</p>
      </div>
      <Link href={host ? `/signup?domain=${encodeURIComponent(host)}` : "/signup"} className={`${buttonClass("primary")} shrink-0`}>
        Start free
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
