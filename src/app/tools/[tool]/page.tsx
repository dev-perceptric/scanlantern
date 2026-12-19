import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SiteShell } from "@/components/SiteChrome";
import { ToolForm } from "@/components/ToolForm";
import { TOOL_IDS, TOOLS, isToolId, type ToolInfo } from "@/lib/tools/catalog";
import { ScanWeekly, TOOL_ICON, ToolSwitch } from "../parts";

interface Props {
  readonly params: Promise<{ readonly tool: string }>;
}

export const dynamicParams = false;

// Next requires a mutable array type here.
export function generateStaticParams(): { readonly tool: string }[] {
  return TOOL_IDS.map((tool) => ({ tool }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tool } = await params;
  if (!isToolId(tool)) return {};
  const info = TOOLS[tool];
  return {
    title: { absolute: `${info.seoTitle} | ScanLantern` },
    description: info.description,
    alternates: { canonical: `/tools/${tool}` },
    openGraph: { title: info.seoTitle, description: info.description, url: `/tools/${tool}`, type: "website" },
  };
}

/** FAQ schema so search engines can show the questions under the result. */
function FaqSchema({ info }: { readonly info: ToolInfo }): ReactNode {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: info.faq.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
  };
  // JSON.stringify output can't close the script tag once "<" is escaped
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\\u003c") }} />;
}

export default async function ToolPage({ params }: Props): Promise<ReactNode> {
  const { tool } = await params;
  if (!isToolId(tool)) notFound();
  const info = TOOLS[tool];
  const Icon = TOOL_ICON[tool];
  return (
    <SiteShell>
      <FaqSchema info={info} />
      <main>
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section grid gap-12 lg:grid-cols-[5fr_7fr] lg:items-start">
            <div>
              <p className="w-label flex items-center gap-2">
                <Icon size={15} aria-hidden="true" />
                Free tool
              </p>
              <h1 className="w-display mt-6">{info.headline}</h1>
              <p className="w-lead mt-6">{info.lead}</p>
            </div>
            <div className="w-fig">
              <p className="w-fig__cap">[ {info.name.toLowerCase()} ]</p>
              <div className="w-plate p-5 sm:p-6">
                <ToolForm tool={tool} placeholder={info.placeholder} />
                <p className="sl-help mt-3">No account needed. Results stay up for 30 days at a link you can share.</p>
              </div>
            </div>
          </div>
        </section>
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section grid gap-10 lg:grid-cols-[4fr_8fr]">
            <h2 className="w-h2">What it checks</h2>
            <dl className="w-rows">
              {info.checks.map((check) => (
                <div key={check.name} className="grid gap-2 py-5 sm:grid-cols-[220px_1fr]">
                  <dt className="font-semibold text-[var(--w-ink)]">{check.name}</dt>
                  <dd className="w-body">{check.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section grid gap-10 lg:grid-cols-[4fr_8fr]">
            <h2 className="w-h2">Questions</h2>
            <div className="w-faq w-rows">
              {info.faq.map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <div className="w-body">{item.a}</div>
                </details>
              ))}
            </div>
          </div>
        </section>
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="w-h3">More free tools</h2>
              <ToolSwitch current={tool} />
            </div>
            <ScanWeekly />
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
