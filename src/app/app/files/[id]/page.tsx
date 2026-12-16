import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, Fingerprint, ListChecks, OctagonAlert, ShieldCheck, TriangleAlert, Webhook, type LucideIcon } from "lucide-react";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { PageTitle, type IdParams } from "@/components/app/PageTitle";
import { IconTile, Notice, SectionTitle, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { LEVEL_CHIP, LEVEL_LABEL, SOURCE_LABEL, VERDICT_CHIP, VERDICT_LABEL, VERDICT_TEXT, fileSize, type FileVerdictName } from "@/lib/file-labels";
import { getFileScan } from "@/lib/file-scans";
import { looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "File scan result" };

const VERDICT_ICON: Readonly<Record<FileVerdictName, LucideIcon>> = { clean: ShieldCheck, risky: TriangleAlert, malicious: OctagonAlert };
const VERDICT_TONE: Readonly<Record<FileVerdictName, "ok" | "high" | "critical">> = { clean: "ok", risky: "high", malicious: "critical" };

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="text-sm text-fg-4">{label}</dt>
      <dd className="min-w-0 break-all text-fg-1">{children}</dd>
    </div>
  );
}

export default async function FileScanPage({ params }: { readonly params: IdParams }): Promise<ReactNode> {
  const { id } = await params;
  const { workspace } = await requireWorkspace();
  const scan = looksLikeId(id) ? await getFileScan(workspace.id, id) : undefined;
  if (!scan) notFound();
  const working = scan.status === "queued" || scan.status === "scanning";
  const clam = typeof scan.engines?.clamav === "string" ? scan.engines.clamav : null;
  return (
    <>
      <Link href="/app/files" className="sl-link mb-6 inline-flex items-center gap-1.5 text-sm"><ArrowLeft size={15} aria-hidden="true" />File scan</Link>
      <PageTitle title={scan.fileName || "Unnamed file"} icon={scan.verdict ? VERDICT_ICON[scan.verdict] : ListChecks}>
        {SOURCE_LABEL[scan.source]} {timeAgo(scan.createdAt)}.
      </PageTitle>
      {working ? <AutoRefresh /> : null}
      {working ? <Notice>Scanning. This page updates by itself.</Notice> : null}
      {scan.status === "failed" ? <Notice kind="error">The scan didn't finish: {scan.error ?? "unknown error"}</Notice> : null}
      {scan.verdict ? (
        <section className={`mb-10 flex items-center gap-5 p-5 ${panelClass}`}>
          <IconTile icon={VERDICT_ICON[scan.verdict]} tone={VERDICT_TONE[scan.verdict]} size="l" />
          <div>
            <span className={VERDICT_CHIP[scan.verdict]}>{VERDICT_LABEL[scan.verdict]}</span>
            <p className="mt-2 text-fg-2">{VERDICT_TEXT[scan.verdict]}</p>
          </div>
        </section>
      ) : null}
      {scan.status === "done" ? (
        <section className="mb-10">
          <SectionTitle icon={ListChecks}>What we found</SectionTitle>
          {scan.findings.length ? (
            <ul className={rowsClass}>
              {scan.findings.map((finding) => (
                <li key={`${finding.code}-${finding.engine}`} className="flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="w-24 shrink-0"><span className={LEVEL_CHIP[finding.level] ?? "sl-chip"}>{LEVEL_LABEL[finding.level] ?? finding.level}</span></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg-1">{finding.name}</span>
                    {finding.detail ? <span className="block text-sm text-fg-3">{finding.detail}</span> : null}
                  </span>
                  <code className="font-mono text-xs text-fg-4">{finding.code}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`p-5 text-fg-3 ${panelClass}`}>Nothing. Every check passed.</p>
          )}
        </section>
      ) : null}
      <section className="mb-10">
        <SectionTitle icon={Fingerprint}>The file</SectionTitle>
        <dl className={rowsClass}>
          <Fact label="Name">{scan.fileName || "Unnamed file"}</Fact>
          {scan.size === null ? null : <Fact label="Size">{fileSize(scan.size)}</Fact>}
          {scan.mime ? <Fact label="Type">{scan.kind ? `${scan.kind} (${scan.mime})` : scan.mime}</Fact> : null}
          {scan.sha256 ? <Fact label="SHA-256"><code className="font-mono text-sm">{scan.sha256}</code></Fact> : null}
          {scan.sha1 ? <Fact label="SHA-1"><code className="font-mono text-sm">{scan.sha1}</code></Fact> : null}
          {scan.md5 ? <Fact label="MD5"><code className="font-mono text-sm">{scan.md5}</code></Fact> : null}
          {scan.sourceUrl ? <Fact label="Downloaded from">{scan.sourceUrl}</Fact> : null}
          {Object.entries(scan.metadata).map(([key, value]) => <Fact key={key} label={key}>{value}</Fact>)}
          {clam ? <Fact label="Virus engine">{clam}</Fact> : null}
        </dl>
      </section>
      {scan.callbackUrl ? (
        <section>
          <SectionTitle icon={Webhook}>Callback</SectionTitle>
          <dl className={rowsClass}>
            <Fact label="URL">{scan.callbackUrl}</Fact>
            <Fact label="Status">{scan.callbackStatus ?? "Not sent"}{scan.callbackAttempts ? `, ${scan.callbackAttempts} tries` : ""}</Fact>
            {scan.callbackError ? <Fact label="Last error">{scan.callbackError}</Fact> : null}
          </dl>
        </section>
      ) : null}
    </>
  );
}
