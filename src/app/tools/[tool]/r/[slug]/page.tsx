import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { SiteShell } from "@/components/SiteChrome";
import { ToolForm } from "@/components/ToolForm";
import { Notice } from "@/components/ui";
import { TOOLS, isToolId } from "@/lib/tools/catalog";
import { loadResult } from "@/lib/tools/store";
import { IssueList, ResultSummary, ResultTable, ScanWeekly, TOOL_ICON } from "../../../parts";

interface Props {
  readonly params: Promise<{ readonly tool: string; readonly slug: string }>;
}

// Results name real customers' domains, so they stay out of search engines.
export const metadata: Metadata = { title: "Check result", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ToolResultPage({ params }: Props): Promise<ReactNode> {
  const { tool, slug } = await params;
  if (!isToolId(tool)) notFound();
  const result = await loadResult(tool, slug);
  if (!result) notFound();
  const info = TOOLS[tool];
  const Icon = TOOL_ICON[tool];
  return (
    <SiteShell>
      <main>
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section grid gap-12 lg:grid-cols-[7fr_5fr] lg:items-start">
            <div className="min-w-0 space-y-8">
              <Link href={`/tools/${tool}`} className="w-label flex items-center gap-2">
                <ArrowLeft size={15} aria-hidden="true" />
                <Icon size={15} aria-hidden="true" />
                {info.name}
              </Link>
              <ResultSummary result={result} />
              {result.note ? <Notice kind={result.grade ? "info" : "error"}>{result.note}</Notice> : null}
              {result.rows.length ? <ResultTable result={result} /> : null}
            </div>
            <div className="w-fig">
              <p className="w-fig__cap">[ check another ]</p>
              <div className="w-plate p-5 sm:p-6">
                <ToolForm tool={tool} placeholder={info.placeholder} />
              </div>
            </div>
          </div>
        </section>
        {result.rows.length ? (
          <>
            <div className="w-sep" />
            <section className="w-rail w-rail--cols">
              <div className="w-pad w-section grid gap-10 lg:grid-cols-[4fr_8fr]">
                <h2 className="w-h2">What to fix</h2>
                <IssueList issues={result.issues} />
              </div>
            </section>
          </>
        ) : null}
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section">
            <ScanWeekly host={result.host} />
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
