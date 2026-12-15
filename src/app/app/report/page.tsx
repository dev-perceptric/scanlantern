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
    <article className="mx-auto max-w-3xl bg-white p-8 print:p-0">
      <div className="no-print mb-6 flex justify-end">
        <PrintButton />
      </div>
      <PageTitle title="Security report">
        {workspace.name}. Made on {today} by ScanLantern.
      </PageTitle>
      <section className="flex items-center gap-5 border-y border-line py-6">
        <GradeBadge grade={grade} size="lg" />
        <div>
          <p className="text-xl font-bold">{GRADE_TEXT[grade]}</p>
          <p className="text-slate">
            {findings.length} open problem{findings.length === 1 ? "" : "s"} on {targets.length} target{targets.length === 1 ? "" : "s"}.
          </p>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="text-lg font-bold">Targets</h2>
        <table className="mt-2 w-full text-left text-sm">
          <thead className="border-b border-line text-slate">
            <tr>
              <th className="py-2 font-semibold">Host</th>
              <th className="py-2 font-semibold">Grade</th>
              {SEVERITIES.map((severity) => (
                <th key={severity} className="py-2 font-semibold">
                  {SEVERITY_LABEL[severity]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {targets.map((item) => (
              <tr key={item.id}>
                <td className="py-2 font-semibold">{item.host}</td>
                <td className="py-2">{item.grade}</td>
                {SEVERITIES.map((severity) => (
                  <td key={severity} className="py-2">
                    {item.openSeverities.filter((value) => value === severity).length}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="mt-10">
        <h2 className="text-lg font-bold">Open problems and fixes</h2>
        {findings.map((finding) => (
          <div key={finding.id} className="mt-6 break-inside-avoid border-t border-line pt-4">
            <div className="flex items-start gap-2">
              <SeverityBadge severity={finding.severity} />
              <h3 className="font-bold">{finding.title}</h3>
            </div>
            <p className="mt-1 text-sm text-slate">{finding.host}</p>
            <p className="mt-2">{finding.summary}</p>
            <ol className="mt-2 list-decimal pl-6 text-sm">
              {finding.fix.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </section>
      <p className="mt-12 text-xs text-slate">
        This report shows what automated scans found from the internet. It is not a penetration test or a PCI ASV scan, and it may not find every problem.
      </p>
    </article>
  );
}
