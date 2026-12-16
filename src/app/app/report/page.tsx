import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { PrintButton } from "@/components/app/PrintButton";
import { Globe, ListChecks, ShieldCheck, Telescope } from "lucide-react";
import { cvssClass, epssText, isHot } from "@/components/app/RiskBits";
import { PAGE_ICON } from "@/components/icons";
import { GradeBadge, LanternMark, SectionTitle, SeverityBadge } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { GRADE_TEXT, gradeFor } from "@/lib/grade";
import { rootDomain } from "@/lib/net";
import { acceptedReasons, listFindings, listSubdomains, listTargets, looksLikeId, type FindingRow } from "@/lib/queries";

export const metadata: Metadata = { title: "Security report" };

function Scores({ finding }: { readonly finding: FindingRow }): ReactNode {
  if (finding.cvssScore === null && finding.epss === null && !finding.kev) return null;
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-fg-3">
      {finding.cvssScore !== null ? <span>CVSS <b className={`font-mono ${cvssClass(finding.cvssScore)}`}>{finding.cvssScore.toFixed(1)}</b></span> : null}
      {finding.epss !== null ? <span>Exploit odds <b className={`font-mono ${isHot(finding.epss, finding.kev) ? "text-critical" : "text-fg-1"}`}>{epssText(finding.epss)}</b></span> : null}
      {finding.kev ? <b className="text-critical">Known exploited (CISA)</b> : null}
      {finding.cves.length ? <span className="font-mono">{finding.cves.join(", ")}</span> : null}
    </p>
  );
}

export default async function ReportPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const target = param((await searchParams).target) ?? "";
  const targetId = looksLikeId(target) ? target : undefined;
  const [allTargets, findings, accepted, reasons] = await Promise.all([
    listTargets(workspace.id),
    listFindings(workspace.id, { status: "open", targetId }),
    listFindings(workspace.id, { status: "accepted", targetId }),
    acceptedReasons(workspace.id),
  ]);
  const targets = allTargets.filter((item) => item.verifiedAt && (!targetId || item.id === targetId));
  const mains = targets.filter((item) => rootDomain(item.host) === item.host);
  const subdomains = (await Promise.all(mains.map((item) => listSubdomains(workspace.id, item.id)))).flat().filter((item) => item.addresses.length);
  const grade = gradeFor(findings.map((finding) => finding.severity));
  const today = new Date().toLocaleDateString("en-US", { dateStyle: "long" });
  return (
    <article data-theme="light" className="mx-auto max-w-3xl rounded-lg bg-ground p-8 text-fg-3 contour sm:p-12 print:rounded-none print:bg-white print:p-0 print:shadow-none">
      <div className="no-print mb-6 flex justify-end">
        <PrintButton />
      </div>
      <PageTitle title="Security report" icon={PAGE_ICON.report}>
        {workspace.name}. Made on {today} by ScanLantern.
      </PageTitle>
      <section className="sl-glow relative flex items-center gap-6 overflow-hidden rounded-lg border border-line py-6 pl-6 [--glow-x:10%] [--glow-y:50%]">
        <GradeBadge grade={grade} size="lg" />
        <div>
          <p className="title-3 text-fg-1">{GRADE_TEXT[grade]}</p>
          <p className="mt-2 text-fg-3">
            {findings.length} open problem{findings.length === 1 ? "" : "s"} on {targets.length} target{targets.length === 1 ? "" : "s"}.
          </p>
        </div>
      </section>
      <section className="mt-8">
        <SectionTitle icon={Globe}>Targets</SectionTitle>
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
      {subdomains.length ? (
        <section className="mt-10 break-inside-avoid">
          <SectionTitle icon={Telescope}>Subdomains found</SectionTitle>
          <p className="mt-2 text-sm text-fg-3">Live names under your main domains, from public certificate logs and DNS data. Watched names are scanned as targets.</p>
          <table className="sl-table mt-3">
            <thead>
              <tr>
                <th className="pl-0!">Name</th>
                <th>Address</th>
                <th>Watched</th>
              </tr>
            </thead>
            <tbody>
              {subdomains.map((item) => (
                <tr key={item.id}>
                  <td className="sl-cell-host pl-0! text-fg-1!">{item.host}</td>
                  <td className="font-mono text-xs">{item.addresses[0]}</td>
                  <td>{item.watchedTargetId ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <section className="mt-10">
        <SectionTitle icon={ListChecks}>Open problems and fixes</SectionTitle>
        {findings.map((finding) => (
          <div key={finding.id} className="mt-6 break-inside-avoid border-t border-bg-4 pt-5">
            <div className="flex items-start gap-3">
              <SeverityBadge severity={finding.severity} />
              <h3 className="font-bold text-fg-1">{finding.title}</h3>
            </div>
            <p className="mt-2 font-mono text-sm text-fg-4">{finding.host}</p>
            <Scores finding={finding} />
            <p className="mt-2 text-fg-2">{finding.summary}</p>
            <ol className="mt-2 list-decimal pl-6 text-sm text-fg-3">
              {finding.fix.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </section>
      {accepted.length ? (
        <section className="mt-10">
          <SectionTitle icon={ShieldCheck}>Accepted risks</SectionTitle>
          <p className="text-sm text-fg-3">Problems the team chose to live with, and why. They don't count against the grade.</p>
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-fg-4">
              <tr>
                <th className="py-2 pr-3 font-semibold">Severity</th>
                <th className="py-2 pr-3 font-semibold">Problem</th>
                <th className="py-2 font-semibold">Why it's OK</th>
              </tr>
            </thead>
            <tbody>
              {accepted.map((finding) => (
                <tr key={finding.id} className="break-inside-avoid border-t border-bg-4 align-top">
                  <td className="py-3 pr-3">{SEVERITY_LABEL[finding.scannerSeverity]}</td>
                  <td className="py-3 pr-3">
                    <span className="font-semibold text-fg-1">{finding.title}</span>
                    <span className="block font-mono text-xs text-fg-4">{finding.host}</span>
                  </td>
                  <td className="py-3 text-fg-2">{reasons.get(finding.id) ?? "No reason given."}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <p className="mt-12 flex items-start gap-3 border-t border-line pt-6 text-xs text-fg-4">
        <span className="shrink-0 text-fg-1">
          <LanternMark />
        </span>
        This report shows what automated scans found from the internet. It is not a penetration test or a PCI ASV scan, and it may not find every problem.
      </p>
    </article>
  );
}
