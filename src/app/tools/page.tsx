import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Wrench } from "lucide-react";
import { SiteShell } from "@/components/SiteChrome";
import { TOOL_IDS, TOOLS } from "@/lib/tools/catalog";
import { ScanWeekly, TOOL_ICON } from "./parts";

export const metadata: Metadata = {
  title: { absolute: "Free security tools: SSL, email and header checks | ScanLantern" },
  description: "Free tools to check any domain's SSL certificate, SPF, DKIM and DMARC email records, and HTTP security headers. No account needed.",
  alternates: { canonical: "/tools" },
};

export default function ToolsPage(): ReactNode {
  return (
    <SiteShell>
      <main>
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section">
            <p className="w-label flex items-center gap-2">
              <Wrench size={15} aria-hidden="true" />
              Free tools
            </p>
            <h1 className="w-display mt-6 max-w-3xl">Check any domain in seconds.</h1>
            <p className="w-lead mt-6 max-w-2xl">Three quick checks anyone can run. No account, no attacks: just the same connections a browser or mail server makes.</p>
          </div>
        </section>
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <ul className="w-pad w-section w-rows">
            {TOOL_IDS.map((id) => {
              const Icon = TOOL_ICON[id];
              const info = TOOLS[id];
              return (
                <li key={id}>
                  <Link href={`/tools/${id}`} className="group grid items-start gap-4 py-7 sm:grid-cols-[48px_1fr_auto]">
                    <span className="grid size-12 place-items-center border border-[var(--w-rule)] bg-white text-[var(--w-blue)]">
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="w-h3 block">{info.name}</span>
                      <span className="w-body mt-2 block max-w-2xl">{info.description}</span>
                    </span>
                    <span className="w-link self-center">
                      Open
                      <ArrowRight aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="w-sep" />
        <section className="w-rail w-rail--cols">
          <div className="w-pad w-section">
            <ScanWeekly />
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
