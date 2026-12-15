import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { PrintButton } from "@/components/app/PrintButton";
import { GradeBadge, SeverityBadge } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { GRADE_TEXT, gradeFor } from "@/lib/grade";
import { listFindings, listTargets, looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "Security report" };

export default async function ReportPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const target = param((await searchParams).target) ?? "";
  const targetId = looksLikeId(target) ? target : undefined;
  const [allTargets, findings] = await Promise.all([listTargets(workspace.id), listFindings(workspace.id, { status: "open", targetId })]);
  const targets = allTargets.filter((item) => item.verifiedAt && (!targetId || item.id === targetId));
  const grade = gradeFor(findings.map((finding) => finding.severity));
  const today = new Date().toLocaleDateString("en-US", { dateStyle: "long" });
  return (
    <article data-theme="light" className="mx-auto max-w-3xl rounded-lg bg-ground p-8 text-fg-3 contour sm:p-12 print:rounded-none print:bg-white print:p-0 print:shadow-none">
      <div className="no-print mb-6 flex justify-end">
        <PrintButton />
      </div>
      <PageTitle title="Security report">
        {workspace.name}. Made on {today} by ScanLantern.
      </PageTitle>
      <section className="flex items-center gap-6 border-y border-bg-4 py-6">
        <GradeBadge grade={grade} size="lg" />
        <div>
          <p className="title-3 text-fg-1">{GRADE_TEXT[grade]}</p>
          <p className="mt-2 text-fg-3">
            {findings.length} open problem{findings.length === 1 ? "" : "s"} on {targets.length} target{targets.length === 1 ? "" : "s"}.
          </p>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="sl-label">Targets</h2>
        <table className="sl-table mt-3">
          <thead>
            <tr>
              <th className="pl-0!">Host</th>
              <th>Grade</th>
              {SEVERITIES.map((severity) => (
                <th key={severity}>
                  {SEVERITY_LABEL[severity]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {targets.map((item) => (
              <tr key={item.id}>
                <td className="sl-cell-host pl-0! text-fg-1!">{item.host}</td>
                <td className="font-bold text-fg-1">{item.grade}</td>
                {SEVERITIES.map((severity) => (
                  <td key={severity} className="tabular-nums">
                    {item.openSeverities.filter((value) => value === severity).length}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="mt-10">
        <h2 className="sl-label">Open problems and fixes</h2>
        {findings.map((finding) => (
          <div key={finding.id} className="mt-6 break-inside-avoid border-t border-bg-4 pt-5">
            <div className="flex items-start gap-3">
              <SeverityBadge severity={finding.severity} />
              <h3 className="font-bold text-fg-1">{finding.title}</h3>
            </div>
            <p className="mt-2 font-mono text-sm text-fg-4">{finding.host}</p>
            <p className="mt-2 text-fg-2">{finding.summary}</p>
            <ol className="mt-2 list-decimal pl-6 text-sm text-fg-3">
              {finding.fix.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </section>
      <p className="mt-12 text-xs text-fg-4">
        This report shows what automated scans found from the internet. It is not a penetration test or a PCI ASV scan, and it may not find every problem.
      </p>
    </article>
  );
}
