import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarDays, Scale } from "lucide-react";
import { PlainPage } from "@/components/SiteChrome";

interface LegalDoc {
  readonly title: string;
  readonly body: readonly (readonly [string, string])[];
}

const UPDATED = "December 15, 2026";

const DOCS: Readonly<Record<string, LegalDoc>> = {
  terms: {
    title: "Terms of service",
    body: [
      ["Using ScanLantern", "By making an account you agree to these terms and to our acceptable use policy. You must be at least 18 and able to make a contract for yourself or your company."],
      ["Your targets", "You may only scan domains, websites and servers that you own or that you have written permission to test. You are responsible for every scan you start."],
      ["What we give you", "ScanLantern points out likely security problems. It does not find every problem, and some findings may be wrong. It is not a PCI ASV scan, a penetration test, or legal advice."],
      ["Paid plans", "Paid plans bill monthly ahead of time. You can cancel any time and keep your plan until the end of the month you paid for. We don't give refunds for part of a month."],
      ["Ending your account", "We may suspend or close accounts that break these terms or the acceptable use policy, with or without notice."],
      ["Limits on our liability", "The service is provided as is. To the extent the law allows, our total liability is limited to what you paid us in the 12 months before the claim."],
      ["Changes", "We may update these terms. If a change matters, we will email account owners at least 14 days before it takes effect."],
    ],
  },
  "acceptable-use": {
    title: "Acceptable use policy",
    body: [
      ["Only scan what you own", "Do not add or scan any target you don't own or don't have written permission to test. Lying about ownership will get your account closed and may be reported."],
      ["Do not get around our checks", "Do not try to get around ownership checks, rate limits, plan limits, or our safety settings, and do not use ScanLantern to reach private networks."],
      ["Do not abuse the service", "Do not use ScanLantern to harm, overload, or break into any system, or to collect data about people."],
      ["Reports", "If you think someone used ScanLantern against you, email abuse@scanlantern.com."],
    ],
  },
  privacy: {
    title: "Privacy policy",
    body: [
      ["What we collect", "Your email address, your password (stored as a one-way hash), the targets you add, scan results, the IP address you sign in from, and a record of important account actions."],
      ["Why we collect it", "To run the service, keep your account safe, send you alerts you asked for, and stop abuse."],
      ["Who we share it with", "We use a small number of service providers to run ScanLantern, such as our hosting company and our email provider. We do not sell your data."],
      ["The free quick check", "When you run the free check on our home page, we keep the domain and your IP address for a short time to limit abuse."],
      ["How long we keep it", "We keep your data while your account is open. When you delete your account, we delete your data within 30 days, apart from records we must keep by law."],
      ["Your rights", "You can ask for a copy of your data or ask us to delete it by emailing privacy@scanlantern.com."],
    ],
  },
};

export function generateStaticParams(): { readonly doc: string }[] {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { readonly params: Promise<{ readonly doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  return { title: DOCS[doc]?.title ?? "Not found" };
}

export default async function LegalPage({ params }: { readonly params: Promise<{ readonly doc: string }> }): Promise<ReactNode> {
  const { doc } = await params;
  const page = DOCS[doc];
  if (!page) notFound();
  return (
    <PlainPage title={page.title} icon={Scale}>
      <p className="sl-label flex items-center gap-2">
        <CalendarDays size={15} aria-hidden="true" />
        Last updated {UPDATED}
      </p>
      {page.body.map(([heading, text]) => (
        <section key={heading}>
          <h2 className="title-3 pt-4">{heading}</h2>
          <p className="mt-1">{text}</p>
        </section>
      ))}
    </PlainPage>
  );
}
