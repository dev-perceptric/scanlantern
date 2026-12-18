import type { ReactNode } from "react";
import { Archive, CalendarCheck, CheckCheck, FileSpreadsheet, KeyRound, ListChecks, Radar, ShieldAlert, Target, Timer } from "lucide-react";
import { LanternMark, SectionTitle, SeverityBadge } from "@/components/ui";
import type { PackSummary } from "@/lib/evidence";
import { SEVERITIES } from "@/lib/findings";
import type { Brand } from "@/lib/reports";

const plural = (count: number, word: string): string => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
const longDay = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

const FILE_TEXT: Readonly<Record<string, string>> = {
  "scans.csv": "Every scan in the period",
  "findings.csv": "Every finding open at any point in the period",
  "finding-history.csv": "Every status change and note",
  "targets.csv": "Systems in scope and how ownership was proven",
  "access.csv": "Who has access, and two-step login",
  "changes.csv": "Changes to the scan setup",
};

function Stat({ icon: Icon, value, label }: { readonly icon: typeof Radar; readonly value: string; readonly label: string }): ReactNode {
  return (
    <div className="rounded-lg border border-line p-4 break-inside-avoid">
      <p className="flex items-center gap-2 text-sm font-semibold text-fg-4">
        <Icon size={15} aria-hidden="true" />
        {label}
      </p>
      <p className="title-2 mt-1 tabular-nums text-fg-1">{value}</p>
    </div>
  );
}

function SeverityTable({ summary }: { readonly summary: PackSummary }): ReactNode {
  return (
    <table className="mt-4 w-full text-left text-sm">
      <thead className="text-fg-4">
        <tr className="border-b border-line-strong">
          <th className="py-2 font-semibold">Severity</th>
          <th className="py-2 text-right font-semibold">Found in period</th>
          <th className="py-2 text-right font-semibold">Fixed in period</th>
          <th className="py-2 text-right font-semibold">Median days to fix</th>
        </tr>
      </thead>
      <tbody>
        {SEVERITIES.map((severity) => (
          <tr key={severity} className="border-b border-line">
            <td className="py-2"><SeverityBadge severity={severity} /></td>
            <td className="py-2 text-right font-mono tabular-nums text-fg-1">{summary.found[severity]}</td>
            <td className="py-2 text-right font-mono tabular-nums text-fg-1">{summary.fixed[severity]}</td>
            <td className="py-2 text-right tabular-nums text-fg-1">{summary.daysToFix[severity] === null ? <span className="text-fg-4">None fixed</span> : <span className="font-mono">{summary.daysToFix[severity]}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Targets({ summary }: { readonly summary: PackSummary }): ReactNode {
  if (!summary.targets.length) return <p className="mt-4 text-fg-3">No targets were set up during this period.</p>;
  return (
    <table className="mt-4 w-full text-left text-sm">
      <thead className="text-fg-4">
        <tr className="border-b border-line-strong">
          <th className="py-2 font-semibold">Target</th>
          <th className="py-2 font-semibold">Schedule today</th>
          <th className="py-2 font-semibold">Ownership proof</th>
          <th className="py-2 text-right font-semibold">Scans</th>
          <th className="py-2 text-right font-semibold">Last scan</th>
        </tr>
      </thead>
      <tbody>
        {summary.targets.map((target) => (
          <tr key={`${target.host}-${target.removedAt ?? ""}`} className="border-b border-line break-inside-avoid">
            <td className="py-2 font-mono text-fg-1">{target.host}</td>
            <td className="py-2 text-fg-3">{target.removedAt ? `Removed ${longDay(target.removedAt)}` : target.schedule}</td>
            <td className="py-2 text-fg-3">{target.method ?? "Not verified"}</td>
            <td className="py-2 text-right font-mono tabular-nums text-fg-1">{target.scans}</td>
            <td className="py-2 text-right text-fg-3">{target.lastScan ? longDay(target.lastScan.slice(0, "YYYY-MM-DD".length)) : "None"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OpenItems({ summary }: { readonly summary: PackSummary }): ReactNode {
  if (!summary.openItems.length) return <p className="mt-4 text-fg-3">No critical or high findings were open at the end of the period.</p>;
  return (
    <>
      <ul className="mt-4 space-y-3">
        {summary.openItems.map((item) => (
          <li key={`${item.host}-${item.title}-${item.since}`} className="rounded-lg border border-line p-4 break-inside-avoid">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={item.severity} />
              <span className="font-semibold text-fg-1">{item.title}</span>
            </div>
            <p className="mt-1 text-sm text-fg-3">
              <span className="font-mono">{item.host}</span>. {item.status} since {longDay(item.since)}.
            </p>
            {item.note ? <p className="mt-1 text-sm text-fg-3">Note: {item.note}</p> : null}
          </li>
        ))}
      </ul>
      {summary.openItemsMore ? <p className="mt-3 text-sm text-fg-4">And {plural(summary.openItemsMore, "more")}, listed in findings.csv.</p> : null}
    </>
  );
}

/** The cover of an evidence pack: printed to summary.pdf by the worker. */
export function EvidenceSummary({ summary, brand }: { readonly summary: PackSummary; readonly brand: Brand }): ReactNode {
  const made = new Date(summary.made).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  const severeFound = summary.found.critical + summary.found.high;
  return (
    <article className="mx-auto max-w-4xl bg-bg-7 p-8 text-fg-3 sm:p-12">
      <header className="flex flex-col gap-6 border-b border-line pb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-3">
          {brand.logo ? (
            // A data: URL from the workspace's own upload, checked to be PNG, JPEG or WebP.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logo} alt={brand.company} className="h-12 max-w-48 object-contain" />
          ) : (
            <>
              <LanternMark size={26} />
              <span className="text-lg font-extrabold text-fg-1">{summary.workspace}</span>
            </>
          )}
        </div>
        <div className="sm:text-right">
          <h1 className="title-2 text-fg-1">Security scanning evidence</h1>
          <p className="mt-1 text-fg-3">
            {longDay(summary.period.start)} to {longDay(summary.period.end)}
          </p>
          <p className="mt-1 text-sm text-fg-4">Made {made} UTC with ScanLantern</p>
        </div>
      </header>

      {summary.dataFrom ? (
        <p className="mt-6 rounded-lg border border-line bg-bg-6 p-4 text-sm text-fg-2">
          This workspace was set up on {longDay(summary.dataFrom)}, after the period started. The pack covers {longDay(summary.dataFrom)} onward.
        </p>
      ) : null}
      {summary.scans.total === 0 ? (
        <p className="mt-6 rounded-lg border border-line bg-bg-6 p-4 text-sm font-semibold text-critical">No scans ran in this period.</p>
      ) : null}

      <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={Target} value={String(summary.targets.length)} label="Targets" />
        <Stat icon={Radar} value={summary.scans.total.toLocaleString("en-US")} label="Scans" />
        <Stat icon={CalendarCheck} value={summary.scans.scheduled.toLocaleString("en-US")} label="Run by schedule" />
        <Stat icon={ShieldAlert} value={String(severeFound)} label="Critical and high found" />
      </section>
      <p className="mt-3 text-sm text-fg-4">
        {plural(summary.scans.done, "scan")} finished and {plural(summary.scans.failed, "scan")} failed. The rest were stopped or still running when the pack was made.
      </p>

      <section className="mt-10 break-inside-avoid">
        <SectionTitle icon={Timer}>Found and fixed</SectionTitle>
        <SeverityTable summary={summary} />
        <p className="mt-3 text-sm text-fg-4">Days to fix count from the scan that first found a problem to the scan that showed it gone.</p>
      </section>

      <section className="mt-10">
        <SectionTitle icon={Target}>Targets in scope</SectionTitle>
        <Targets summary={summary} />
      </section>

      <section className="mt-10">
        <SectionTitle icon={ListChecks}>Critical and high findings open at the end</SectionTitle>
        <p className="mt-2 text-sm text-fg-4">Including ones marked as an accepted risk or a false positive, with the note left at the time.</p>
        <OpenItems summary={summary} />
      </section>

      <section className="mt-10 break-inside-avoid">
        <SectionTitle icon={KeyRound}>Access</SectionTitle>
        <p className="mt-3 text-fg-3">
          {plural(summary.members, "person")} can open this workspace today. {summary.membersWithout2fa ? `${plural(summary.membersWithout2fa, "person")} ${summary.membersWithout2fa === 1 ? "doesn't" : "don't"} use two-step login.` : "Everyone uses two-step login."}
        </p>
      </section>

      <section className="mt-10 break-inside-avoid">
        <SectionTitle icon={Archive}>Files in this pack</SectionTitle>
        <ul className="mt-3 space-y-2 text-sm">
          {summary.files.map((file) => (
            <li key={file.name} className="flex items-center gap-2">
              <FileSpreadsheet size={15} className="text-fg-4" aria-hidden="true" />
              <span className="font-mono text-fg-1">{file.name}</span>
              <span className="text-fg-3">{FILE_TEXT[file.name] ?? ""}, {plural(file.rows, "row")}</span>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <CheckCheck size={15} className="text-fg-4" aria-hidden="true" />
            <span className="font-mono text-fg-1">manifest.json</span>
            <span className="text-fg-3">SHA-256 hash of every file, to show nothing changed</span>
          </li>
        </ul>
        <p className="mt-4 text-sm text-fg-4">Times are in UTC. controls.md lists which SOC 2 points these files are commonly used for. Your auditor decides what counts as evidence.</p>
      </section>
    </article>
  );
}
