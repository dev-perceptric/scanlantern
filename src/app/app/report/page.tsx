import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FileDown, FileText, Globe, Link2, SlidersHorizontal, Tag } from "lucide-react";
import { Prop, Props, Section } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { PrintButton } from "@/components/app/PrintButton";
import { ReportView } from "@/components/report/ReportView";
import { buttonClass, inputClass } from "@/components/ui";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { listTags, listTargets, looksLikeId } from "@/lib/queries";
import { REPORT_KINDS, REPORT_KIND_LABEL, brandFor, isReportKind, reportData, type ReportScope } from "@/lib/reports";
import { createShareLink, makePdf } from "../report-actions";

export const metadata: Metadata = { title: "Security report" };

const PILL =
  "inline-flex h-7 max-w-full items-center truncate rounded-full px-2.5 text-[12.5px] font-semibold text-fg-3 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:text-fg-1 hover:duration-0";
const PILL_ON = "bg-fg-1 !text-ground shadow-none hover:!bg-fg-1";

function Pill({ query, name, value, label, mono = false }: { readonly query: Record<string, string>; readonly name: string; readonly value: string; readonly label: string; readonly mono?: boolean }): ReactNode {
  const active = (query[name] ?? "") === value;
  const next = new URLSearchParams({ ...query, [name]: value });
  if (!value) next.delete(name);
  if (name === "target" && value) next.delete("tag");
  if (name === "tag" && value) next.delete("target");
  return (
    <Link href={`/app/report?${next.toString()}`} aria-current={active ? "true" : undefined} className={`${PILL} ${active ? PILL_ON : ""} ${mono ? "font-mono text-[12px]" : ""}`}>
      {label}
    </Link>
  );
}

function ScopeFields({ scope }: { readonly scope: ReportScope }): ReactNode {
  return (
    <>
      <input type="hidden" name="kind" value={scope.kind} />
      <input type="hidden" name="target" value={scope.targetId ?? ""} />
      <input type="hidden" name="tag" value={scope.tag ?? ""} />
    </>
  );
}

export default async function ReportPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const kindParam = param(raw.kind) ?? "";
  const target = param(raw.target) ?? "";
  const tag = param(raw.tag) ?? "";
  const scope: ReportScope = { kind: isReportKind(kindParam) ? kindParam : "executive", targetId: looksLikeId(target) ? target : null, tag: !looksLikeId(target) && tag ? tag : null };
  const query = { ...(kindParam ? { kind: kindParam } : {}), ...(scope.targetId ? { target } : {}), ...(scope.tag ? { tag } : {}) };
  const [data, brand, targets, tags] = await Promise.all([reportData(workspace.id, workspace.name, scope), brandFor(workspace.id), listTargets(workspace.id), listTags(workspace.id)]);
  const verified = targets.filter((item) => item.verifiedAt);
  const editable = canEdit(workspace);
  const actions = (
    <>
      {editable ? (
        <form action={createShareLink} className="flex gap-2">
          <ScopeFields scope={scope} />
          <select name="days" defaultValue="30" aria-label="Link lasts" className={`${inputClass} !w-auto`}>
            <option value="7">Link for 7 days</option>
            <option value="30">Link for 30 days</option>
            <option value="90">Link for 90 days</option>
          </select>
          <button type="submit" className={buttonClass("shade")}>
            <Link2 aria-hidden="true" />
            Share link
          </button>
        </form>
      ) : null}
      {editable ? (
        <form action={makePdf}>
          <ScopeFields scope={scope} />
          <button type="submit" className={buttonClass("shade")}>
            <FileDown aria-hidden="true" />
            Make PDF
          </button>
        </form>
      ) : null}
      <PrintButton />
    </>
  );
  return (
    <>
      <div className="no-print">
        <PageTitle title="Live report" icon={PAGE_ICON.report} action={actions}>
          The report your clients see, built from today&apos;s findings.
        </PageTitle>
        <Flash error={param(raw.error)} />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] print:block">
        <ReportView data={data} brand={brand} />
        <aside className="no-print">
          <Section icon={SlidersHorizontal} title="Showing">
            <Props>
              <Prop icon={FileText} label="Report">
                <span className="flex flex-wrap gap-1.5">
                  {REPORT_KINDS.map((kind) => (
                    <Pill key={kind} query={query} name="kind" value={kind === "executive" ? "" : kind} label={REPORT_KIND_LABEL[kind]} />
                  ))}
                </span>
              </Prop>
              {verified.length > 1 ? (
                <Prop icon={Globe} label="Target">
                  <span className="flex flex-wrap gap-1.5">
                    <Pill query={query} name="target" value="" label="All" />
                    {verified.map((item) => (
                      <Pill key={item.id} query={query} name="target" value={item.id} label={item.host} mono />
                    ))}
                  </span>
                </Prop>
              ) : null}
              {tags.length ? (
                <Prop icon={Tag} label="Tag">
                  <span className="flex flex-wrap gap-1.5">
                    <Pill query={query} name="tag" value="" label="Any" />
                    {tags.map((item) => (
                      <Pill key={item} query={query} name="tag" value={item} label={item} />
                    ))}
                  </span>
                </Prop>
              ) : null}
            </Props>
          </Section>
        </aside>
      </div>
    </>
  );
}
