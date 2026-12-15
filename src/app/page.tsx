import Link from "next/link";
import type { ReactNode } from "react";
import { QuickCheck } from "@/components/QuickCheck";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { buttonClass } from "@/components/ui";
import { PLANS, PLAN_IDS, SCHEDULE_LABEL } from "@/lib/plans";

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

const PLAN_NOTES: Readonly<Record<(typeof PLAN_IDS)[number], string>> = {
  free: "For trying it on your own site.",
  starter: "For a small business or a startup getting ready for SOC 2.",
  pro: "For teams with lots of apps and servers.",
  msp: "For IT providers who look after many clients. Reports carry your logo.",
};

function Hero(): ReactNode {
  return (
    <section className="beam text-white">
      <SiteHeader dark />
      <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-24 pt-10 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
        <div>
          <h1 className="text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl">See what hackers see.</h1>
          <p className="mt-5 max-w-xl text-lg text-white/80">
            ScanLantern finds every website and server your business has on the internet, scans them for security holes, and tells you how to fix each one in plain English.
          </p>
          <div className="mt-8 max-w-xl">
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
    <div className="hidden self-start pt-8 lg:block" aria-hidden="true">
      <ul className="space-y-3 font-mono text-[15px]">
        {FORGOTTEN.map(({ host, lit }) => (
          <li key={host} className={lit ? "rounded-md bg-lamp/15 px-4 py-3 text-lamp-soft ring-1 ring-lamp/50" : "px-4 text-white/30"}>
            {host}
            {lit ? (
              <span className="mt-2 block font-sans text-sm text-white">
                <span className="mr-2 rounded bg-sev-critical px-2 py-0.5 text-xs font-semibold">Critical</span>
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
    <section className="mx-auto max-w-6xl px-5 py-20">
      <h2 className="max-w-xl text-3xl font-bold tracking-tight">How it works</h2>
      <ol className="mt-10 grid gap-10 md:grid-cols-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="border-t-2 border-night pt-4">
            <span className="text-4xl font-bold text-lamp" style={{ WebkitTextStroke: "1px var(--color-night)" }}>
              {index + 1}
            </span>
            <h3 className="mt-2 text-lg font-bold">{step.title}</h3>
            <p className="mt-2 text-slate">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WhatWeCheck(): ReactNode {
  return (
    <section className="bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">What we check</h2>
          <p className="mt-3 text-slate">
            We use the same open-source tools security teams use. Every finding says what we saw, why it matters, and what to do next.
          </p>
          <Link href="/scanner" className="mt-4 inline-block font-semibold underline decoration-lamp decoration-2 underline-offset-4">
            How our scanner behaves
          </Link>
        </div>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {CHECKS.map((check) => (
            <div key={check.name}>
              <dt className="font-bold">{check.name}</dt>
              <dd className="mt-1 text-slate">{check.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Pricing(): ReactNode {
  return (
    <section id="pricing" className="mx-auto max-w-6xl px-5 py-20">
      <h2 className="text-3xl font-bold tracking-tight">Pricing</h2>
      <p className="mt-3 max-w-xl text-slate">Start free. Pay monthly. Cancel any time.</p>
      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-night">
              <th className="py-3 pr-4 font-semibold">Plan</th>
              <th className="py-3 pr-4 font-semibold">Price</th>
              <th className="py-3 pr-4 font-semibold">Targets</th>
              <th className="py-3 pr-4 font-semibold">Fastest schedule</th>
              <th className="py-3 font-semibold">Good for</th>
            </tr>
          </thead>
          <tbody>
            {PLAN_IDS.map((id) => {
              const plan = PLANS[id];
              const fastest = plan.schedules.filter((schedule) => schedule !== "off")[0];
              return (
                <tr key={id} className="border-b border-line align-top">
                  <td className="py-4 pr-4 text-lg font-bold">{plan.name}</td>
                  <td className="py-4 pr-4">
                    {plan.priceMonthly ? <span className="text-lg font-bold">${plan.priceMonthly}</span> : <span className="text-lg font-bold">$0</span>}
                    <span className="text-slate">{id === "msp" ? " and up a month" : " a month"}</span>
                  </td>
                  <td className="py-4 pr-4">{id === "msp" ? `${plan.maxTargets} or more` : plan.maxTargets}</td>
                  <td className="py-4 pr-4">{fastest ? SCHEDULE_LABEL[fastest] : "Manual"}</td>
                  <td className="py-4 text-slate">{PLAN_NOTES[id]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-10 flex flex-wrap items-center gap-4">
        <Link href="/signup" className={buttonClass("primary")}>
          Start free
        </Link>
        <p className="text-sm text-slate">No card needed for the free plan.</p>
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
