import Link from "next/link";
import type { ReactNode } from "react";
import { QuickCheck } from "@/components/QuickCheck";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { buttonClass } from "@/components/ui";
import { PLANS, PLAN_IDS, PORT_DEPTH_LABEL, SCHEDULE_LABEL, fastestSchedule, type PlanId } from "@/lib/plans";

const FORGOTTEN = [
  { host: "www.acme-dental.com", lit: false },
  { host: "staging.acme-dental.com", lit: true },
  { host: "old-admin.acme-dental.com", lit: false },
  { host: "mail.acme-dental.com", lit: false },
  { host: "dev-api.acme-dental.com", lit: false },
  { host: "backup.acme-dental.com", lit: false },
] as const;

const STEPS = [
  { title: "Add your domain", text: "Type in a website or server you run. We list every subdomain we can find for it, including ones you forgot about." },
  { title: "Prove you own it", text: "Add one DNS record or upload one small file. We only scan things you own, so nobody can use us to attack someone else." },
  { title: "We scan it", text: "We check open ports, SSL, email spoofing protection, website settings, and thousands of known flaws. Then we do it again on your schedule." },
  { title: "You fix it", text: "Each problem comes with plain steps to fix it. When the next scan stops seeing it, we mark it fixed. If it comes back, we tell you." },
] as const;

const CHECKS = [
  { name: "Open ports", text: "Databases, remote desktop, and admin panels that anyone on the internet can reach." },
  { name: "SSL and TLS", text: "Expired or untrusted certificates, old protocols, and weak ciphers." },
  { name: "Known flaws", text: "Thousands of tests for known bugs, exposed files, and default logins, run in safe mode." },
  { name: "Email spoofing", text: "Missing or weak SPF and DMARC records that let scammers send mail as you." },
  { name: "Website settings", text: "Missing security headers, no HTTPS redirect, and software versions you're giving away." },
  { name: "Forgotten subdomains", text: "Test sites and old servers you stopped watching but are still online." },
] as const;

const PLAN_NOTES: Readonly<Record<PlanId, string>> = {
  free: "For trying it on your own site.",
  starter: "For a small business or a startup getting ready for SOC 2.",
  pro: "For teams with lots of apps and servers.",
  msp: "For IT providers who look after many clients. Reports carry your logo.",
};

const FEATURED_PLAN: PlanId = "starter";

function Hero(): ReactNode {
  return (
    <section className="sl-grid-bg shadow-[0_1px_0_var(--bg-6)]">
      <SiteHeader />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-14 px-5 pb-24 pt-14 lg:grid-cols-[1.15fr_1fr] lg:pb-32 lg:pt-20">
        <div>
          <h1 className="display text-[44px] text-fg-1 sm:text-[64px]">See what hackers see.</h1>
          <p className="subtitle mt-6 max-w-xl text-fg-2">
            ScanLantern finds every website and server your business has on the internet, scans them for security holes, and tells you how to fix each one in plain English.
          </p>
          <div className="mt-10 max-w-xl">
            <QuickCheck />
          </div>
        </div>
        <ForgottenList />
      </div>
    </section>
  );
}

function ForgottenList(): ReactNode {
  return (
    <div className="sl-window hidden self-start lg:block" aria-hidden="true">
      <div className="sl-window__bar">
        <span className="sl-window__dots">
          <i />
          <i />
          <i />
        </span>
        <span className="sl-label sl-window__title">Subdomains found</span>
      </div>
      <ul className="space-y-1 p-3 font-mono text-[15px]">
        {FORGOTTEN.map(({ host, lit }) => (
          <li key={host} className={lit ? "rounded-md bg-bg-6 px-4 py-3 text-fg-1 shadow-[inset_0_0_0_1px_var(--lamp)]" : "px-4 py-2 text-fg-4"}>
            {host}
            {lit ? (
              <span className="mt-2 flex items-center gap-3 font-sans text-sm text-fg-2">
                <span className="sl-sev sl-sev--critical">Critical</span>
                Docker API open to the internet on port 2375
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HowItWorks(): ReactNode {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
      <h2 className="title-2 max-w-xl text-fg-1">How it works</h2>
      <ol className="mt-12 grid gap-px overflow-hidden rounded-lg bg-bg-6 contour md:grid-cols-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="bg-bg-7 p-6 lg:p-8">
            <span className="sl-label text-lamp-ink">Step {index + 1}</span>
            <h3 className="mt-4 text-xl font-bold text-fg-1">{step.title}</h3>
            <p className="mt-3 text-fg-3">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WhatWeCheck(): ReactNode {
  return (
    <section className="bg-deep shadow-[0_-1px_0_var(--bg-6),0_1px_0_var(--bg-6)]">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 py-24 lg:grid-cols-[1fr_2fr] lg:py-32">
        <div>
          <h2 className="title-2 text-fg-1">What we check</h2>
          <p className="mt-4 text-fg-3">
            We use the same open-source tools security teams use. Every finding says what we saw, why it matters, and what to do next.
          </p>
          <Link href="/scanner" className="sl-link mt-6 inline-block font-semibold">
            How our scanner behaves
          </Link>
        </div>
        <dl className="grid gap-px overflow-hidden rounded-lg bg-bg-6 contour sm:grid-cols-2">
          {CHECKS.map((check) => (
            <div key={check.name} className="bg-bg-7 p-6">
              <dt className="font-bold text-fg-1">{check.name}</dt>
              <dd className="mt-2 text-sm text-fg-3">{check.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function PlanCard({ id }: { readonly id: PlanId }): ReactNode {
  const plan = PLANS[id];
  const fastest = fastestSchedule(plan);
  const featured = id === FEATURED_PLAN;
  return (
    <div className={featured ? "sl-card sl-card--featured" : "sl-card"}>
      <div className="sl-card__head flex items-center justify-between">
        <span className="sl-label">{plan.name}</span>
        {featured ? <span className="sl-label text-lamp-ink">Recommended</span> : null}
      </div>
      <p className="title-2 text-fg-1">
        ${plan.priceMonthly}
        <span className="small text-fg-4">{id === "msp" ? " and up a month" : " a month"}</span>
      </p>
      <p className="mt-4 text-sm text-fg-3">{PLAN_NOTES[id]}</p>
      <dl className="mt-6 space-y-2 text-sm">
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Targets</dt>
          <dd className="text-fg-1">{id === "msp" ? `${plan.maxTargets}+` : plan.maxTargets}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Fastest scans</dt>
          <dd className="text-fg-1">{fastest ? SCHEDULE_LABEL[fastest] : "Manual"}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Port scan</dt>
          <dd className="text-right text-fg-1">{PORT_DEPTH_LABEL[plan.ports]}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">OpenVAS network scan</dt>
          <dd className="text-fg-1">{plan.openvas ? "Yes" : "No"}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Attack, API and login scans</dt>
          <dd className="text-fg-1">{plan.attack ? "Yes" : "No"}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Internal agents</dt>
          <dd className="text-fg-1">{plan.agents || "No"}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-bg-6 pt-2">
          <dt className="text-fg-4">Nessus import</dt>
          <dd className="text-fg-1">{plan.nessus ? "Yes" : "No"}</dd>
        </div>
      </dl>
    </div>
  );
}

function Pricing(): ReactNode {
  return (
    <section id="pricing" className="mx-auto max-w-6xl px-5 py-24 lg:py-32">
      <h2 className="title-2 text-fg-1">Pricing</h2>
      <p className="mt-4 max-w-xl text-fg-3">Start free. Pay monthly. Cancel any time.</p>
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_IDS.map((id) => (
          <PlanCard key={id} id={id} />
        ))}
      </div>
      <div className="mt-12 flex flex-wrap items-center gap-5">
        <Link href="/signup" className={buttonClass("primary")}>
          Start free <span className="sl-arrow">→</span>
        </Link>
        <p className="text-sm text-fg-4">No card needed for the free plan.</p>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <>
      <Hero />
      <main>
        <HowItWorks />
        <WhatWeCheck />
        <Pricing />
      </main>
      <SiteFooter />
    </>
  );
}
