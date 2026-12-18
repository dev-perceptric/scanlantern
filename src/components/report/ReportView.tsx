import type { CSSProperties, ReactNode } from "react";
import { CheckCheck, Flame, Globe, ListChecks, Plus, ShieldCheck, Target, Telescope } from "lucide-react";
import { cvssClass, epssText, isHot } from "@/components/app/RiskBits";
import { GradeBadge, LanternMark, SectionTitle, SeverityBadge } from "@/components/ui";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { GRADE_TEXT } from "@/lib/grade";
import type { FindingRow } from "@/lib/queries";
import { REPORT_KIND_LABEL, type Brand, type ReportData } from "@/lib/reports";

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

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

function Header({ data, brand }: { readonly data: ReportData; readonly brand: Brand }): ReactNode {
  const day = data.madeAt.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
  return (
    <header className="flex flex-col gap-6 border-b border-line pb-8 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-center gap-3">
        {brand.logo ? (
          // A data: URL from the workspace's own upload, checked to be PNG, JPEG or WebP.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logo} alt={brand.company} className="h-12 max-w-48 object-contain" />
        ) : (
          <>
            {brand.hideUs ? <span className="size-6 rounded-md bg-[var(--brand)]" aria-hidden="true" /> : <LanternMark size={26} />}
            <span className="text-lg font-extrabold text-fg-1">{brand.company}</span>
          </>
        )}
      </div>
      <div className="sm:text-right">
        <h1 className="title-2 text-fg-1">{REPORT_KIND_LABEL[data.scope.kind]}</h1>
        <p className="mt-1 text-fg-3">
          {data.subject}. Made on {day}
          {brand.hideUs ? "." : " with ScanLantern."}
        </p>
      </div>
    </header>
  );
}

function GradeCard({ data }: { readonly data: ReportData }): ReactNode {
  return (
    <section className="mt-8 flex items-center gap-6 rounded-lg border border-line p-6 break-inside-avoid">
      <GradeBadge grade={data.grade} size="lg" />
      <div>
        <p className="title-3 text-fg-1">{GRADE_TEXT[data.grade]}</p>
        <p className="mt-2 text-fg-3">
          {plural(data.open.length, "open problem")} on {plural(data.targets.length, "target")}.
        </p>
      </div>
    </section>
  );
}

function Stat({ icon: Icon, value, label }: { readonly icon: typeof Plus; readonly value: number; readonly label: string }): ReactNode {
  return (
    <div className="rounded-lg border border-line p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-fg-4">
        <Icon size={15} aria-hidden="true" />
        {label}
      </p>
      <p className="title-2 mt-1 tabular-nums text-fg-1">{value}</p>
    </div>
  );
}

function Trend({ data }: { readonly data: ReportData }): ReactNode {
  return (
    <section className="mt-6 grid grid-cols-2 gap-3 break-inside-avoid sm:grid-cols-4">
      <Stat icon={ListChecks} value={data.open.length} label="Open now" />
      <Stat icon={Plus} value={data.found} label={`New in ${data.trendDays} days`} />
      <Stat icon={CheckCheck} value={data.fixed} label={`Fixed in ${data.trendDays} days`} />
      <Stat icon={ShieldCheck} value={data.accepted.length} label="Accepted risks" />
    </section>
  );
}

function TopRisks({ data }: { readonly data: ReportData }): ReactNode {
  return (
    <section className="mt-10">
      <SectionTitle icon={Flame}>Fix these first</SectionTitle>
      {data.topRisks.length ? (
        <ol className="mt-3 divide-y divide-line rounded-lg border border-line">
          {data.topRisks.map((finding, index) => (
            <li key={finding.id} className="flex gap-4 p-4 break-inside-avoid">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--brand)_22%,transparent)] font-mono text-xs font-bold text-fg-1">{index + 1}</span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={finding.severity} />
                  <span className="font-bold text-fg-1">{finding.title}</span>
                </p>
                <p className="mt-1 font-mono text-sm text-fg-4">{finding.host}</p>
                <Scores finding={finding} />
                {finding.fix.steps[0] ? <p className="mt-2 text-sm text-fg-2">Fix: {finding.fix.steps[0]}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-fg-3">No open findings. Nice work.</p>
      )}
      {data.open.length > data.topRisks.length ? <p className="mt-3 text-sm text-fg-4">Plus {plural(data.open.length - data.topRisks.length, "more open problem")}, listed in the technical report.</p> : null}
    </section>
  );
}

function TargetsTable({ data }: { readonly data: ReportData }): ReactNode {
  return (
    <section className="mt-10 break-inside-avoid">
      <SectionTitle icon={Globe}>Targets</SectionTitle>
      <table className="sl-table mt-3">
        <thead>
          <tr>
            <th className="pl-0!">Host</th>
            <th>Grade</th>
            {SEVERITIES.map((severity) => (
              <th key={severity}>{SEVERITY_LABEL[severity]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.targets.map((item) => (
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
  );
}

function Subdomains({ data }: { readonly data: ReportData }): ReactNode {
  if (!data.subdomains.length) return null;
  return (
    <section className="mt-10 break-inside-avoid">
      <SectionTitle icon={Telescope}>Subdomains found</SectionTitle>
      <p className="mt-2 text-sm text-fg-3">Live names under the main domains, from public certificate logs and DNS data. Watched names are scanned as targets.</p>
      <table className="sl-table mt-3">
        <thead>
          <tr>
            <th className="pl-0!">Name</th>
            <th>Address</th>
            <th>Watched</th>
          </tr>
        </thead>
        <tbody>
          {data.subdomains.map((item) => (
            <tr key={item.id}>
              <td className="sl-cell-host pl-0! text-fg-1!">{item.host}</td>
              <td className="font-mono text-xs">{item.addresses[0]}</td>
              <td>{item.watchedTargetId ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function AllProblems({ data }: { readonly data: ReportData }): ReactNode {
  return (
    <section className="mt-10">
      <SectionTitle icon={ListChecks}>Open problems and fixes</SectionTitle>
      {data.open.length ? null : <p className="mt-3 text-fg-3">No open findings. Nice work.</p>}
      {data.open.map((finding) => (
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
  );
}

function AcceptedRisks({ data }: { readonly data: ReportData }): ReactNode {
  if (!data.accepted.length) return null;
  return (
    <section className="mt-10">
      <SectionTitle icon={ShieldCheck}>Accepted risks</SectionTitle>
      <p className="text-sm text-fg-3">Problems the team chose to live with, and why. They don&apos;t count against the grade.</p>
      <table className="mt-4 w-full text-left text-sm">
        <thead className="text-fg-4">
          <tr>
            <th className="py-2 pr-3 font-semibold">Severity</th>
            <th className="py-2 pr-3 font-semibold">Problem</th>
            <th className="py-2 font-semibold">Why it&apos;s OK</th>
          </tr>
        </thead>
        <tbody>
          {data.accepted.map((finding) => (
            <tr key={finding.id} className="break-inside-avoid border-t border-bg-4 align-top">
              <td className="py-3 pr-3">{SEVERITY_LABEL[finding.scannerSeverity]}</td>
              <td className="py-3 pr-3">
                <span className="font-semibold text-fg-1">{finding.title}</span>
                <span className="block font-mono text-xs text-fg-4">{finding.host}</span>
              </td>
              <td className="py-3 text-fg-2">{data.reasons.get(finding.id) ?? "No reason given."}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function AcceptedNote({ data }: { readonly data: ReportData }): ReactNode {
  if (!data.accepted.length) return null;
  return (
    <p className="mt-10 flex items-center gap-2 text-sm text-fg-3">
      <ShieldCheck size={15} aria-hidden="true" />
      Accepted risks: {data.accepted.length}. The technical report lists each one with the reason it was accepted.
    </p>
  );
}

/** A report on white paper, in the workspace's branding. The same view backs the app, share links and PDFs. */
export function ReportView({ data, brand, actions }: { readonly data: ReportData; readonly brand: Brand; readonly actions?: ReactNode }): ReactNode {
  const style = { "--brand": brand.color } as CSSProperties; // a custom property React's style type doesn't list
  const executive = data.scope.kind === "executive";
  return (
    <article
      data-theme="light"
      style={style}
      className="mx-auto max-w-3xl overflow-hidden rounded-lg border-t-[6px] border-t-[var(--brand)] bg-ground p-8 text-fg-3 contour sm:p-12 print:max-w-none print:rounded-none print:bg-white print:p-0 print:shadow-none"
    >
      {actions ? <div className="no-print mb-8 flex flex-wrap justify-end gap-3">{actions}</div> : null}
      <Header data={data} brand={brand} />
      <GradeCard data={data} />
      {executive ? <Trend data={data} /> : null}
      {executive ? <TopRisks data={data} /> : null}
      <TargetsTable data={data} />
      {executive ? null : <Subdomains data={data} />}
      {executive ? null : <AllProblems data={data} />}
      {executive ? <AcceptedNote data={data} /> : <AcceptedRisks data={data} />}
      <footer className="mt-12 space-y-2 border-t border-line pt-6 text-xs text-fg-4">
        {brand.footer ? <p className="text-sm text-fg-2">{brand.footer}</p> : null}
        <p className="flex items-start gap-3">
          {brand.hideUs ? <Target size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> : <span className="shrink-0 text-fg-1"><LanternMark size={16} /></span>}
          This report shows what automated scans found from the internet. It is not a penetration test or a PCI ASV scan, and it may not find every problem.
        </p>
      </footer>
    </article>
  );
}
