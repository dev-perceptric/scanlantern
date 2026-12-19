import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Activity, AlertCircle, ArrowLeft, Bug, Fingerprint, FileText, FileType, Hash, HardDrive, Info, Link2, ListChecks, OctagonAlert, ShieldAlert, ShieldCheck, TriangleAlert, Webhook, type LucideIcon } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { PageTitle, type IdParams } from "@/components/app/PageTitle";
import { Notice, timeAgo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { LEVEL_CHIP, LEVEL_LABEL, SOURCE_LABEL, VERDICT_CHIP, VERDICT_LABEL, VERDICT_TEXT, fileSize, type FileVerdictName } from "@/lib/file-labels";
import { getFileScan } from "@/lib/file-scans";
import { looksLikeId } from "@/lib/queries";

export const metadata: Metadata = { title: "File scan result" };

const VERDICT_ICON: Readonly<Record<FileVerdictName, LucideIcon>> = { clean: ShieldCheck, risky: TriangleAlert, malicious: OctagonAlert };

const FINDING_COLUMNS: readonly Column[] = [
  { label: "Level", icon: ShieldAlert, width: "120px" },
  { label: "Finding", icon: ListChecks },
  { label: "Rule", icon: Hash, width: "200px" },
];

function Hash256({ children }: { readonly children: string }): ReactNode {
  return <code className="break-all font-mono text-[12.5px]">{children}</code>;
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
      <p className="mb-4 text-sm">
        <Link href="/app/files" className="inline-flex items-center gap-2 text-fg-3 hover:text-fg-1"><ArrowLeft size={15} aria-hidden="true" />File scan</Link>
      </p>
      <PageTitle title={scan.fileName || "Unnamed file"} icon={scan.verdict ? VERDICT_ICON[scan.verdict] : ListChecks}>
        {SOURCE_LABEL[scan.source]} {timeAgo(scan.createdAt)}.
      </PageTitle>
      {working ? <AutoRefresh /> : null}
      {working ? <div className="mb-6"><Notice>Scanning. This page updates by itself.</Notice></div> : null}
      {scan.status === "failed" ? <div className="mb-6"><Notice kind="error">The scan didn't finish: {scan.error ?? "unknown error"}</Notice></div> : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {scan.status === "done" ? (
            <Section icon={ListChecks} title="What we found" meta={`${scan.findings.length} finding${scan.findings.length === 1 ? "" : "s"}`}>
              <Sheet columns={FINDING_COLUMNS} label="What we found" minWidth="520px" empty={scan.findings.length ? undefined : "Nothing. Every check passed."}>
                {scan.findings.map((finding) => (
                  <tr key={`${finding.code}-${finding.engine}`}>
                    <Cell>
                      <span className={LEVEL_CHIP[finding.level] ?? "sl-chip"}>{LEVEL_LABEL[finding.level] ?? finding.level}</span>
                    </Cell>
                    <TitleCell icon={Bug}>
                      {finding.name}
                      {finding.detail ? <span className="block text-[13px] font-normal text-fg-3">{finding.detail}</span> : null}
                    </TitleCell>
                    <Cell mono muted>{finding.code}</Cell>
                  </tr>
                ))}
              </Sheet>
            </Section>
          ) : null}
          {scan.callbackUrl ? (
            <Section icon={Webhook} title="Callback">
              <Props>
                <Prop icon={Link2} label="URL"><span className="break-all">{scan.callbackUrl}</span></Prop>
                <Prop icon={Activity} label="Status">
                  {scan.callbackStatus ?? "Not sent"}
                  {scan.callbackAttempts ? `, ${scan.callbackAttempts} tries` : ""}
                </Prop>
                {scan.callbackError ? <Prop icon={AlertCircle} label="Last error">{scan.callbackError}</Prop> : null}
              </Props>
            </Section>
          ) : null}
        </div>
        <aside className="min-w-0">
          <Section icon={Fingerprint} title="The file">
            <Props>
              {scan.verdict ? (
                <Prop icon={VERDICT_ICON[scan.verdict]} label="Verdict">
                  <span>
                    <span className={VERDICT_CHIP[scan.verdict]}>{VERDICT_LABEL[scan.verdict]}</span>
                    <span className="mt-1.5 block text-[13px] text-fg-3">{VERDICT_TEXT[scan.verdict]}</span>
                  </span>
                </Prop>
              ) : null}
              <Prop icon={FileText} label="Name"><span className="break-all">{scan.fileName || "Unnamed file"}</span></Prop>
              {scan.size === null ? null : <Prop icon={HardDrive} label="Size">{fileSize(scan.size)}</Prop>}
              {scan.mime ? <Prop icon={FileType} label="Type">{scan.kind ? `${scan.kind} (${scan.mime})` : scan.mime}</Prop> : null}
              {scan.sha256 ? <Prop icon={Hash} label="SHA-256"><Hash256>{scan.sha256}</Hash256></Prop> : null}
              {scan.sha1 ? <Prop icon={Hash} label="SHA-1"><Hash256>{scan.sha1}</Hash256></Prop> : null}
              {scan.md5 ? <Prop icon={Hash} label="MD5"><Hash256>{scan.md5}</Hash256></Prop> : null}
              {scan.sourceUrl ? <Prop icon={Link2} label="Downloaded from"><span className="break-all">{scan.sourceUrl}</span></Prop> : null}
              {Object.entries(scan.metadata).map(([key, value]) => <Prop key={key} icon={Info} label={key}><span className="break-all">{value}</span></Prop>)}
              {clam ? <Prop icon={ShieldCheck} label="Virus engine">{clam}</Prop> : null}
            </Props>
          </Section>
        </aside>
      </div>
    </>
  );
}
