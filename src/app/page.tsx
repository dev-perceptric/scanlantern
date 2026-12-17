import Link from "next/link";
import type { ReactNode } from "react";
import { QuickCheck } from "@/components/QuickCheck";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import {
  ArrowRight,
  Braces,
  Bug,
  CalendarClock,
  Check,
  Cpu,
  CreditCard,
  FileScan,
  Flame,
  Globe,
  KeyRound,
  Lock,
  MailWarning,
  Minus,
  Network,
  Radar,
  ScanSearch,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Telescope,
  Upload,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "@/components/icons";
import { IconTile, SeverityBadge, buttonClass } from "@/components/ui";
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
  { icon: Globe, title: "Add your domain", text: "Type in a website or server you run. We list every subdomain we can find for it, including ones you forgot about." },
  { icon: KeyRound, title: "Prove you own it", text: "Add one DNS record or upload one small file. We only scan things you own, so nobody can use us to attack someone else." },
  { icon: Radar, title: "We scan it", text: "We check open ports, SSL, email spoofing protection, website settings, and thousands of known flaws. Then we do it again on your schedule." },
  { icon: Wrench, title: "You fix it", text: "Each problem comes with plain steps to fix it. When the next scan stops seeing it, we mark it fixed. If it comes back, we tell you." },
] as const;

const CHECKS = [
  { icon: Network, name: "Open ports", text: "Databases, remote desktop, and admin panels that anyone on the internet can reach." },
  { icon: Lock, name: "SSL and TLS", text: "Expired or untrusted certificates, old protocols, and weak ciphers." },
  { icon: Bug, name: "Known flaws", text: "Thousands of tests for known bugs, exposed files, and default logins, run in safe mode." },
  { icon: MailWarning, name: "Email spoofing", text: "Missing or weak SPF and DMARC records that let scammers send mail as you." },
  { icon: Settings2, name: "Website settings", text: "Missing security headers, no HTTPS redirect, and software versions you're giving away." },
  { icon: Telescope, name: "Forgotten subdomains", text: "Test sites and old servers you stopped watching but are still online." },
  { icon: Swords, name: "Attack and API scans", text: "A ZAP active scan of your web app and its API, logged in as a real user if you want." },
  { icon: Cpu, name: "Inside your network", text: "A small agent scans private networks from the inside and only connects out over HTTPS." },
  { icon: FileScan, name: "Files", text: "Viruses, malware, Office macros, PDF scripts and programs hiding as documents, in any file you upload." },
  { icon: Braces, name: "API", text: "Add targets, start scans, scan files and pull findings into your own tools and tickets." },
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
    <section className="sl-glow relative overflow-hidden bg-deep shadow-[0_1px_0_var(--line)] [--glow-x:78%] [--glow-y:42%]">
      <div aria-hidden="true" className="sl-rings pointer-events-none absolute inset-0" />
      <div className="relative">
        <SiteHeader />
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-14 px-5 pb-24 pt-14 lg:grid-cols-[1.1fr_1fr] lg:pb-32 lg:pt-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-bg-7 px-3 py-1.5 text-sm font-semibold text-fg-2 contour">
              <ScanSearch size={16} aria-hidden="true" className="text-lamp-ink" />
              External and internal security scans
            </p>
            <h1 className="display mt-6 text-[44px] text-fg-1 sm:text-[64px]">See what hackers see.</h1>
            <p className="subtitle mt-6 max-w-xl text-fg-2">
              ScanLantern finds every website and server your business has on the internet, scans them for security holes, and tells you how to fix each one in plain English.
            </p>
            <div className="mt-10 max-w-xl">
              <QuickCheck />
            </div>
          </div>
          <ForgottenList />
        </div>
      </div>
    </section>
  );
}

function ForgottenList(): ReactNode {
  return (
    <div className="sl-window hidden self-center lg:block" aria-hidden="true">
      <div className="sl-window__bar">
        <span className="sl-window__dots">
          <i />
          <i />
          <i />
        </span>
        <span className="sl-window__title flex items-center justify-center gap-2 text-sm font-semibold text-fg-3">
          <Telescope size={15} />
          Subdomains found
        </span>
      </div>
      <ul className="space-y-1 p-3 font-mono text-[15px]">
        {FORGOTTEN.map(({ host, lit }) => (
          <li key={host} className={lit ? "rounded-md bg-lamp-soft px-4 py-3 text-fg-1 shadow-[inset_0_0_0_1px_var(--lamp)]" : "flex items-center gap-3 px-4 py-2 text-fg-4"}>
            {lit ? (
              <span className="flex items-center gap-3">
                <Flame size={16} className="text-lamp-ink" />
                {host}
              </span>
            ) : (
              <>
                <Globe size={15} className="text-fg-6" />
                {host}
              </>
            )}
            {lit ? (
              <span className="mt-3 flex items-center gap-3 font-sans text-sm text-fg-2">
                <SeverityBadge severity="critical" />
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
      <ol className="mt-12 grid gap-6 md:grid-cols-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="relative">
            <div className="flex items-center gap-3">
              <IconTile icon={step.icon} tone="lamp" size="l" />
              <span aria-hidden="true" className="h-px flex-1 bg-[linear-gradient(90deg,var(--line-strong),transparent)]" />
            </div>
            <p className="mt-5 text-sm font-semibold text-lamp-ink">Step {index + 1}</p>
            <h3 className="mt-1 text-xl font-bold text-fg-1">{step.title}</h3>
            <p className="mt-3 text-fg-3">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WhatWeCheck(): ReactNode {
  return (
    <section className="bg-deep shadow-[0_-1px_0_var(--line),0_1px_0_var(--line)]">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 py-24 lg:grid-cols-[1fr_2fr] lg:py-32">
        <div>
          <h2 className="title-2 text-fg-1">What we check</h2>
          <p className="mt-4 text-fg-3">
            We use the same open-source tools security teams use. Every finding says what we saw, why it matters, and what to do next.
          </p>
          <Link href="/scanner" className="sl-link mt-6 inline-flex items-center gap-2 font-semibold">
            <ShieldCheck size={17} aria-hidden="true" />
            How our scanner behaves
          </Link>
        </div>
        <dl className="grid gap-px overflow-hidden rounded-lg bg-line contour sm:grid-cols-2">
          {CHECKS.map((check) => (
            <div key={check.name} className="flex gap-4 bg-bg-7 p-6">
              <IconTile icon={check.icon} />
              <div>
                <dt className="font-bold text-fg-1">{check.name}</dt>
                <dd className="mt-1.5 text-sm text-fg-3">{check.text}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function FileScanBand(): ReactNode {
  return (
    <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 py-24 lg:grid-cols-[1fr_1.2fr] lg:py-32">
      <div>
        <IconTile icon={FileScan} tone="lamp" size="l" />
        <h2 className="title-2 mt-6 text-fg-1">Scan files before anyone opens them</h2>
        <p className="mt-4 text-fg-3">
          Drop a file in the app, or send every customer upload to our API. ClamAV, thousands of YARA malware rules and our own checks look inside it, and you get a clear answer: clean, risky or malicious.
        </p>
        <p className="mt-4 text-fg-3">We throw the file away after the scan. Only the result is kept.</p>
      </div>
      <div className="sl-window" aria-label="Example file scan with the API">
        <div className="sl-window__bar">
          <span className="sl-window__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="sl-window__title text-sm font-semibold text-fg-3">POST /api/v1/files</span>
        </div>
        <div className="sl-window__body">
          <span className="k-dim">$ curl -H &quot;Authorization: Bearer $KEY&quot; -F &quot;file=@invoice.pdf.exe&quot; \</span>
          {"\n"}
          <span className="k-dim">    https://scanlantern.com/api/v1/files</span>
          {"\n\n"}
          {"{ \"verdict\": "}
          <span className="k-crit">&quot;malicious&quot;</span>
          {",\n  \"findings\": [\n    { \"level\": "}
          <span className="k-crit">&quot;malicious&quot;</span>
          {", \"name\": \"Win.Trojan.Agent\" },\n    { \"level\": "}
          <span className="k-high">&quot;risky&quot;</span>
          {", \"name\": \"Hidden program extension\" }\n  ],\n  \"file\": { \"size\": 48128, \"sha256\": \"9f2c…\" } }"}
        </div>
      </div>
    </section>
  );
}

function Yes({ on }: { readonly on: boolean }): ReactNode {
  return on ? <Check size={17} aria-label="Yes" className="text-ok" /> : <Minus size={17} aria-label="No" className="text-fg-6" />;
}

function PlanRow({ icon: Icon, label, children }: { readonly icon: LucideIcon; readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line pt-2.5">
      <dt className="flex shrink-0 items-center gap-2 whitespace-nowrap text-fg-4">
        <Icon size={15} aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-right text-fg-1">{children}</dd>
    </div>
  );
}

function PlanCard({ id }: { readonly id: PlanId }): ReactNode {
  const plan = PLANS[id];
  const fastest = fastestSchedule(plan);
  const featured = id === FEATURED_PLAN;
  return (
    <div className={featured ? "sl-card sl-card--featured" : "sl-card"}>
      <div className="sl-card__head flex items-center justify-between">
        <span className="font-bold text-fg-1">{plan.name}</span>
        {featured ? (
          <span className="flex items-center gap-1.5 text-sm font-semibold text-lamp-ink">
            <Sparkles size={15} aria-hidden="true" />
            Recommended
          </span>
        ) : null}
      </div>
      <p className="title-2 text-fg-1">
        ${plan.priceMonthly}
        <span className="small text-fg-4">{id === "msp" ? " and up a month" : " a month"}</span>
      </p>
      <p className="mt-4 text-sm text-fg-3">{PLAN_NOTES[id]}</p>
      <dl className="mt-6 space-y-2.5 text-sm">
        <PlanRow icon={Target} label="Targets">
          {id === "msp" ? `${plan.maxTargets}+` : plan.maxTargets}
        </PlanRow>
        <PlanRow icon={CalendarClock} label="Fastest scans">
          {fastest ? SCHEDULE_LABEL[fastest] : "Manual"}
        </PlanRow>
        <PlanRow icon={Network} label="Port scan">
          {PORT_DEPTH_LABEL[plan.ports]}
        </PlanRow>
        <PlanRow icon={Server} label="OpenVAS">
          <Yes on={plan.openvas} />
        </PlanRow>
        <PlanRow icon={Swords} label="Attack, API, login">
          <Yes on={plan.attack} />
        </PlanRow>
        <PlanRow icon={Cpu} label="Internal agents">
          {plan.agents ? plan.agents : <Yes on={false} />}
        </PlanRow>
        <PlanRow icon={Upload} label="Nessus import">
          <Yes on={plan.nessus} />
        </PlanRow>
        <PlanRow icon={FileScan} label="File scans">
          {plan.fileScans.toLocaleString("en-US")} a month
        </PlanRow>
        <PlanRow icon={Braces} label="API">
          <Yes on={plan.api} />
        </PlanRow>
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
          Start free
          <ArrowRight aria-hidden="true" className="sl-arrow" />
        </Link>
        <p className="flex items-center gap-2 text-sm text-fg-4">
          <CreditCard size={15} aria-hidden="true" />
          No card needed for the free plan.
        </p>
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
        <FileScanBand />
        <Pricing />
      </main>
      <SiteFooter />
    </>
  );
}
