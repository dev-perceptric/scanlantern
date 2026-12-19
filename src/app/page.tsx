import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Bell, Check, Copy, Cpu, FileCheck2, FileText, Folder, FolderOpen, Globe, LayoutDashboard, Palette, Terminal, TicketCheck } from "lucide-react";
import { QuickCheck } from "@/components/QuickCheck";
import { SiteShell } from "@/components/SiteChrome";
import type { LucideIcon } from "@/components/icons";
import { PLANS, PLAN_IDS, PORT_DEPTH_LABEL, SCHEDULE_LABEL, fastestSchedule, fileSizeLabel, type PlanId } from "@/lib/plans";

/* ---------- Figure 1: hosts by checks ---------- */

const MATRIX_COLS = 36;
const ROW_STEP = 7;
const COL_STEP = 13;
const PATTERN = 23;
const FIND_AT = 0;
const FIXED_AT = 11;
const SCANNED_BELOW = 6;
const HOSTS = ["www", "app", "api", "mail", "vpn", "staging", "old-admin", "dev-api", "backup", "status", "cdn", "files"] as const;

type Cell = "find" | "scan" | "fixed" | "idle";

/** A fixed pattern so the figure looks the same on every load. */
function cellAt(row: number, col: number): Cell {
  const value = (row * ROW_STEP + col * COL_STEP + row * col) % PATTERN;
  if (value === FIND_AT) return "find";
  if (value === FIXED_AT) return "fixed";
  if (value < SCANNED_BELOW) return "scan";
  return "idle";
}

const CELL_CLASS: Readonly<Record<Cell, string>> = {
  find: "w-cell w-cell--find",
  scan: "w-cell w-cell--scan",
  fixed: "w-cell w-cell--fixed",
  idle: "w-cell",
};

const LEGEND: readonly { readonly cell: Cell; readonly label: string }[] = [
  { cell: "find", label: "Open finding" },
  { cell: "scan", label: "Checked, clean" },
  { cell: "fixed", label: "Fixed since last scan" },
  { cell: "idle", label: "Not checked yet" },
];

const HERO_STATS = [
  { value: "12", label: "hosts found" },
  { value: "432", label: "checks run" },
  { value: "9", label: "open findings" },
  { value: "6", label: "fixed this week" },
] as const;

function Hero(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad pb-14 pt-20 lg:pt-28">
        <h1 className="w-display max-w-[860px]">See what hackers see.</h1>
        <p className="w-lead mt-6">
          ScanLantern finds every website and server your business has on the internet, scans them for security holes, and tells you how to fix each one in plain English.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/signup" className="w-btn w-btn--lg">
            Sign up free
          </Link>
          <Link href="#check" className="w-btn w-btn--line w-btn--lg">
            Scan my site
          </Link>
        </div>
      </div>
      <div className="w-pad pb-20">
        <figure className="w-fig">
          <figcaption className="w-fig__cap">[ fig. 1 — one domain, every host, every check ]</figcaption>
          <span className="w-fig__dot" aria-hidden="true" />
          <div className="w-plate grid lg:grid-cols-[1fr_260px]">
            <div className="w-dots overflow-x-auto p-6 sm:p-8">
              <div className="grid min-w-[640px] gap-[7px]" aria-hidden="true">
                {HOSTS.map((host, row) => (
                  <div key={host} className="flex items-center gap-[7px]">
                    <span className="w-caption w-[88px] shrink-0 truncate text-right">{host}</span>
                    {Array.from({ length: MATRIX_COLS }, (_, col) => (
                      <span key={col} className={CELL_CLASS[cellAt(row, col)]} />
                    ))}
                  </div>
                ))}
              </div>
              <p className="w-caption mt-5">acme-dental.com · example data</p>
            </div>
            <div className="border-t border-[var(--w-rule)] lg:border-l lg:border-t-0">
              <ul className="space-y-3 p-6">
                {LEGEND.map((item) => (
                  <li key={item.cell} className="flex items-center gap-3 text-sm">
                    <span className={CELL_CLASS[item.cell]} aria-hidden="true" />
                    {item.label}
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 border-t border-[var(--w-rule)]">
                {HERO_STATS.map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse border-b border-r border-[var(--w-rule)] p-5 even:border-r-0">
                    <dt className="w-caption mt-1">{stat.label}</dt>
                    <dd className="w-mono text-[30px] font-medium leading-none tracking-[-0.04em]">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}

/* ---------- Strip ---------- */

const ENGINES = ["Nuclei", "OWASP ZAP", "OpenVAS", "Nmap", "testssl.sh", "ClamAV", "YARA"] as const;

function EngineStrip(): ReactNode {
  return (
    <section className="w-rail">
      <div className="w-pad flex flex-col gap-6 py-10 lg:flex-row lg:items-center">
        <p className="w-label shrink-0 lg:w-[260px]">Built on open-source scanners</p>
        <ul className="flex flex-1 flex-wrap items-center justify-between gap-x-8 gap-y-4">
          {ENGINES.map((name) => (
            <li key={name} className="w-mono text-[17px] font-medium tracking-tight text-[var(--w-ink-2)]">
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Two column: forgotten hosts ---------- */

const SUBDOMAINS = [
  { host: "www.acme-dental.com", note: "200 · nginx", hot: false },
  { host: "staging.acme-dental.com", note: "Docker API open on 2375", hot: true },
  { host: "old-admin.acme-dental.com", note: "Login page, no HTTPS", hot: false },
  { host: "mail.acme-dental.com", note: "DMARC missing", hot: false },
  { host: "dev-api.acme-dental.com", note: "Swagger UI public", hot: false },
  { host: "backup.acme-dental.com", note: "Directory listing on", hot: false },
] as const;

const SIDEBAR = [
  { icon: LayoutDashboard, label: "Overview" },
  { icon: Globe, label: "Targets" },
  { icon: FileCheck2, label: "Findings" },
  { icon: FileText, label: "Reports" },
] as const;

const SIDEBAR_PICK = "Targets";

function Forgotten(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section grid gap-12 lg:grid-cols-[5fr_7fr] lg:items-center">
        <div>
          <h2 className="w-h2">Find the servers you forgot about.</h2>
          <p className="w-body mt-6 max-w-md">
            Type in one domain. We list every subdomain we can find in DNS and public certificate logs, then scan each one. The old test site your last developer left running shows up here.
          </p>
          <Link href="/signup" className="w-link mt-8">
            Find my subdomains
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <figure className="w-fig">
          <figcaption className="w-fig__cap">[ fig. 2 — subdomains found ]</figcaption>
          <div className="w-plate grid text-sm sm:grid-cols-[150px_1fr]">
            <ul className="hidden border-r border-[var(--w-rule)] bg-[#fbfaff] p-3 sm:block" aria-hidden="true">
              {SIDEBAR.map((item) => (
                <li key={item.label} className={item.label === SIDEBAR_PICK ? "flex items-center gap-2 bg-[var(--w-blue)] px-3 py-2 text-white" : "flex items-center gap-2 px-3 py-2 text-[var(--w-ink-2)]"}>
                  <item.icon size={14} />
                  {item.label}
                </li>
              ))}
            </ul>
            <ul className="w-rows m-3">
              {SUBDOMAINS.map((item) => (
                <li key={item.host} className={item.hot ? "flex flex-wrap items-center justify-between gap-2 bg-[var(--w-blue-4)] px-3 py-2.5" : "flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"}>
                  <span className="w-mono text-[13px]">{item.host}</span>
                  <span className={item.hot ? "w-tag !border-[var(--critical)] !text-[var(--critical)]" : "w-caption"}>{item.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </figure>
      </div>
    </section>
  );
}

/* ---------- API code viewer ---------- */

const TREE = [
  { name: "api/v1", nested: false, pick: false },
  { name: "targets", nested: true, pick: false },
  { name: "scans", nested: true, pick: false },
  { name: "findings", nested: true, pick: true },
  { name: "files", nested: true, pick: false },
  { name: "evidence", nested: true, pick: false },
  { name: "tickets", nested: true, pick: false },
] as const;

type Tok = readonly [cls: string, text: string];

const CODE: readonly (readonly Tok[])[] = [
  [["k", "curl"], ["", " -H "], ["s", '"Authorization: Bearer $SL_KEY"'], ["", " \\"]],
  [["", "  https://scanlantern.com/api/v1/findings?status=open"]],
  [],
  [["", "{"]],
  [["", '  "findings": [']],
  [["", "    {"]],
  [["", '      "title": '], ["s", '"Docker API open to the internet"'], ["", ","]],
  [["", '      "severity": '], ["bad", '"critical"'], ["", ","]],
  [["", '      "host": '], ["s", '"staging.acme-dental.com"'], ["", ","]],
  [["", '      "port": '], ["k", "2375"], ["", ","]],
  [["", '      "first_seen": '], ["s", '"2026-12-14"'], ["", ","]],
  [["", '      "fix": '], ["s", '"Close port 2375 or bind it to localhost."']],
  [["", "    }"]],
  [["", "  ],"]],
  [["", '  "total": '], ["k", "9"]],
  [["", "}"]],
];

const LINE_PAD = 2;

function ApiViewer(): ReactNode {
  return (
    <section id="api" className="w-rail w-rail--cols">
      <div className="w-pad w-section">
        <div className="max-w-2xl">
          <h2 className="w-h2">Everything in the app is in the API.</h2>
          <p className="w-body mt-6">Add targets, start scans, scan files and pull findings into your own tools. One key, plain JSON, and the same rules as the app.</p>
        </div>
        <figure className="w-fig mt-12">
          <figcaption className="w-fig__cap">[ fig. 3 — GET /api/v1/findings ]</figcaption>
          <div className="w-plate grid md:grid-cols-[210px_1fr]">
            <ul className="border-b border-[var(--w-rule)] py-3 text-[13px] md:border-b-0 md:border-r" aria-label="API endpoints">
              {TREE.map((item) => (
                <li
                  key={item.name}
                  className={`w-mono flex items-center gap-2 py-1.5 pr-3 ${item.nested ? "pl-9" : "pl-4"} ${item.pick ? "bg-[var(--w-blue)] text-white" : "text-[var(--w-ink-2)]"}`}
                >
                  {item.nested ? <Folder size={14} aria-hidden="true" /> : <FolderOpen size={14} aria-hidden="true" />}
                  {item.name}
                </li>
              ))}
            </ul>
            <pre className="w-code overflow-x-auto p-5">
              {CODE.map((line, index) => (
                <span key={index} className="block">
                  <span className="n">{`${String(index + 1).padStart(LINE_PAD, " ")}   `}</span>
                  {line.map(([cls, text], part) => (
                    <span key={part} className={cls}>
                      {text}
                    </span>
                  ))}
                </span>
              ))}
            </pre>
          </div>
        </figure>
      </div>
    </section>
  );
}

/* ---------- Numbered checks ---------- */

const CHECKS = [
  { name: "Open ports", text: "Databases, remote desktop and admin panels anyone can reach." },
  { name: "SSL and TLS", text: "Expired certificates, old protocols and weak ciphers." },
  { name: "Known flaws", text: "Thousands of tests for known bugs, exposed files and default logins." },
  { name: "Email spoofing", text: "Missing SPF and DMARC records that let scammers mail as you." },
  { name: "Website settings", text: "Missing security headers, no HTTPS redirect, leaked versions." },
  { name: "Attack and API scans", text: "A ZAP active scan of your app and API, logged in if you want." },
  { name: "Inside your network", text: "A small agent scans private networks and only calls out over HTTPS." },
  { name: "Files", text: "Viruses, macros, PDF scripts and programs hiding as documents." },
] as const;

const NUMBER_PAD = 2;

function Checks(): ReactNode {
  return (
    <section id="checks" className="w-rail">
      <div className="w-pad pt-24">
        <h2 className="w-h2 max-w-2xl">Eight kinds of checks. One list of findings.</h2>
        <Link href="/scanner" className="w-link mt-6">
          How our scanner behaves
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      <ol className="mt-14 grid border-t border-[var(--w-rule)] sm:grid-cols-2 lg:grid-cols-4">
        {CHECKS.map((check, index) => (
          <li key={check.name} className="border-b border-[var(--w-rule)] p-6 pb-10 sm:border-r sm:even:border-r-0 lg:even:border-r lg:[&:nth-child(4n)]:border-r-0 lg:[&:nth-last-child(-n+4)]:border-b-0">
            <p className="w-caption">{String(index + 1).padStart(NUMBER_PAD, "0")}</p>
            <h3 className="w-h3 mt-8">{check.name}</h3>
            <p className="w-body mt-2">{check.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Hairline list and grey box ---------- */

const FEATURES = [
  { icon: Bell, name: "Alerts", text: "Email, Slack, Teams or a webhook when something new turns up." },
  { icon: FileCheck2, name: "SOC 2 evidence", text: "One ZIP with scans, fixes and dates your auditor can read." },
  { icon: TicketCheck, name: "Ticket sync", text: "Findings open Jira, Linear or GitHub issues and close them when fixed." },
  { icon: Palette, name: "Your logo on reports", text: "MSPs send clients reports with their own name and color." },
  { icon: Cpu, name: "Internal agent", text: "Scan office networks and private servers from the inside." },
] as const;

const SYNC_ROWS = [
  { title: "Docker API open on 2375", where: "Jira SEC-412" },
  { title: "TLS 1.0 still enabled", where: "Linear OPS-88" },
  { title: "DMARC record missing", where: "GitHub #231" },
] as const;

const SYNC_PROGRESS = "64%";

function Features(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section grid gap-12 lg:grid-cols-2 lg:items-start">
        <div>
          <h2 className="w-h2">Scans that fit the way you already work.</h2>
          <ul className="w-rows mt-10">
            {FEATURES.map((item) => (
              <li key={item.name} className="flex gap-4 py-5">
                <item.icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--w-blue)]" />
                <div>
                  <h3 className="w-h3">{item.name}</h3>
                  <p className="w-body mt-1">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <figure className="w-grey p-6 sm:p-10">
          <figcaption className="sr-only">Example of findings sent to ticket trackers</figcaption>
          <div className="w-plate p-6">
            <div className="flex items-center justify-between">
              <p className="w-label">Ticket sync</p>
              <p className="w-caption">3 of 3 sent</p>
            </div>
            <ul className="mt-5 space-y-3">
              {SYNC_ROWS.map((row) => (
                <li key={row.title} className="flex items-center gap-3 border border-[var(--w-rule)] px-3 py-3">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--w-lime)]" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span className="flex-1 text-sm">{row.title}</span>
                  <span className="w-caption hidden sm:inline">{row.where}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <div className="flex justify-between">
                <span className="w-caption">Next scan</span>
                <span className="w-caption">Mon 02:00 UTC</span>
              </div>
              <div className="mt-2 h-1.5 bg-[var(--w-blue-3)]">
                <div className="h-full bg-[var(--w-blue)]" style={{ width: SYNC_PROGRESS }} />
              </div>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}

/* ---------- File scanning ---------- */

const FILE_FACTS = [
  ["Largest file", `${fileSizeLabel(PLANS.starter.fileMb)} on paid plans`],
  ["Engines", "ClamAV, YARA, Office, PDF, images"],
  ["Answer", "clean, risky or malicious"],
  ["Kept after scan", "The result and the hash"],
] as const;

function Files(): ReactNode {
  return (
    <section id="files" className="w-rail w-rail--cols">
      <div className="w-pad w-section grid gap-12 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 className="w-h2">Scan files before anyone opens them.</h2>
          <p className="w-body mt-6 max-w-md">
            Drop a file in the app, or send every customer upload to our API. ClamAV, thousands of YARA rules and our own checks look inside it. We delete the file when the scan ends.
          </p>
          <Link href="/signup" className="w-link mt-8">
            Scan a file
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <dl className="w-rows">
          {FILE_FACTS.map(([key, value]) => (
            <div key={key} className="flex justify-between gap-6 py-4">
              <dt className="w-label">{key}</dt>
              <dd className="w-mono text-right text-sm">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ---------- Metrics figure ---------- */

const CHART_W = 300;
const CHART_H = 90;

/** Chart points, written as a space-separated string of sample values. */
function linePoints(series: string): string {
  const values = series.split(" ").map(Number);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = CHART_W / (values.length - 1);
  return values.map((value, index) => `${index * step},${CHART_H - ((value - min) / span) * CHART_H}`).join(" ");
}

const METRICS = [
  { label: "Grade", tag: "A–F", value: "B+", note: "up from D in six weeks", series: "1 1 2 2 3 3 4 4 4 5", rows: [["Week 1", "D"], ["Week 6", "B+"]] },
  { label: "Open findings", tag: "count", value: "9", note: "down from 47", series: "47 41 38 30 26 19 15 12 10 9", rows: [["Critical", "0"], ["High", "2"]] },
  { label: "Time to fix", tag: "days", value: "3.2", note: "median for high and critical", series: "14 12 11 9 8 6 5 4 3.5 3.2", rows: [["Fastest", "4 h"], ["Slowest", "11 d"]] },
] as const;

function Metrics(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section">
        <h2 className="w-h2 mx-auto max-w-2xl text-center">Watch the holes close, week by week.</h2>
        <p className="w-body mx-auto mt-6 max-w-xl text-center">Every scan is kept, so you can see what got fixed and how fast. The same numbers go into your reports.</p>
        <figure className="w-fig mt-12">
          <figcaption className="w-fig__cap">[ fig. 4 — six weeks on one workspace, sample data ]</figcaption>
          <div className="w-plate grid md:grid-cols-3">
            {METRICS.map((metric) => (
              <div key={metric.label} className="border-b border-[var(--w-rule)] p-6 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
                <div className="flex items-center gap-2">
                  <span className="w-label">{metric.label}</span>
                  <span className="w-tag w-tag--muted">{metric.tag}</span>
                </div>
                <p className="w-mono mt-6 text-[48px] font-medium leading-none tracking-[-0.04em]">{metric.value}</p>
                <p className="w-caption mt-2">{metric.note}</p>
                <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="mt-6 h-[90px] w-full overflow-visible" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={linePoints(metric.series)} fill="none" stroke="var(--w-blue)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                </svg>
                <dl className="w-rows mt-6">
                  {metric.rows.map(([key, value]) => (
                    <div key={key} className="flex justify-between py-2 text-sm">
                      <dt className="text-[var(--w-ink-3)]">{key}</dt>
                      <dd className="w-mono">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </figure>
      </div>
    </section>
  );
}

/* ---------- Layers ---------- */

const LAYERS = [
  { name: "Domain", chips: ["DNS", "Subdomains", "SPF", "DMARC"], tone: "bg-[var(--w-blue-4)]" },
  { name: "Network", chips: ["All 65,535 ports", "Nmap", "OpenVAS"], tone: "bg-[var(--w-blue-3)]" },
  { name: "Web app", chips: ["TLS", "Headers", "Nuclei", "ZAP", "API", "Login"], tone: "bg-[var(--w-blue-2)]" },
  { name: "Files", chips: ["ClamAV", "YARA", "Macros", "PDF scripts"], tone: "bg-[var(--w-blue)] text-white w-layer--dark" },
] as const;

function Layers(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section grid gap-12 lg:grid-cols-[5fr_7fr] lg:items-center">
        <div>
          <h2 className="w-h2">Scan at every layer.</h2>
          <p className="w-body mt-6 max-w-md">From the DNS records at the top down to the files your customers upload. Turn on the layers you need for each target.</p>
        </div>
        <ul className="space-y-2">
          {LAYERS.map((layer) => (
            <li key={layer.name} className={`flex flex-wrap items-center gap-3 px-5 py-5 ${layer.tone}`}>
              <span className="w-label w-28 !text-current">{layer.name}</span>
              {layer.chips.map((chip) => (
                <span key={chip} className="w-chip">
                  {chip}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Quick check ---------- */

function TryIt(): ReactNode {
  return (
    <section id="check" className="w-rail w-rail--cols scroll-mt-6">
      <div className="w-pad w-section grid gap-12 lg:grid-cols-[5fr_7fr] lg:items-start">
        <div>
          <h2 className="w-h2">Try it on your own domain.</h2>
          <p className="w-body mt-6 max-w-md">A quick check looks at SSL, email spoofing and website settings in about ten seconds. No account needed.</p>
        </div>
        <div className="w-fig">
          <p className="w-fig__cap">[ fig. 5 — quick check ]</p>
          <div className="w-plate p-5 sm:p-6">
            <QuickCheck />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Pricing ---------- */

const PLAN_NOTES: Readonly<Record<PlanId, string>> = {
  free: "For trying it on your own site.",
  starter: "For a small business or a startup getting ready for SOC 2.",
  pro: "For teams with lots of apps and servers.",
  msp: "For IT providers who look after many clients.",
};

const FEATURED_PLAN: PlanId = "starter";
const NONE = "—";

function yesNo(on: boolean): string {
  return on ? "Yes" : NONE;
}

function planRows(id: PlanId): readonly (readonly [string, string])[] {
  const plan = PLANS[id];
  const fastest = fastestSchedule(plan);
  return [
    ["Targets", id === "msp" ? `${plan.maxTargets}+` : String(plan.maxTargets)],
    ["Fastest scans", fastest ? SCHEDULE_LABEL[fastest] : "Manual"],
    ["Port scan", PORT_DEPTH_LABEL[plan.ports]],
    ["Attack and API scans", yesNo(plan.attack)],
    ["Internal agents", plan.agents ? String(plan.agents) : NONE],
    ["File scans a month", plan.fileScans.toLocaleString("en-US")],
    ["SOC 2 evidence", yesNo(plan.evidence)],
    ["Your logo on reports", yesNo(plan.whiteLabel)],
  ];
}

function PlanColumn({ id }: { readonly id: PlanId }): ReactNode {
  const plan = PLANS[id];
  const pick = id === FEATURED_PLAN;
  return (
    <div className={pick ? "w-plan w-plan--pick" : "w-plan"}>
      <div className="flex items-center justify-between">
        <h3 className="w-label">{plan.name}</h3>
        {pick ? <span className="w-tag">Most picked</span> : null}
      </div>
      <p className="w-mono mt-6 text-[40px] font-medium leading-none tracking-[-0.04em]">
        ${plan.priceMonthly}
        <span className="w-caption ml-1 tracking-normal">{id === "msp" ? "/mo and up" : "/mo"}</span>
      </p>
      <p className="w-body mt-4 min-h-[48px]">{PLAN_NOTES[id]}</p>
      <dl className="w-rows mt-6 flex-1">
        {planRows(id).map(([key, value]) => (
          <div key={key} className="flex justify-between gap-3 py-2 text-[13.5px]">
            <dt className="whitespace-nowrap text-[var(--w-ink-3)]">{key}</dt>
            <dd className="w-mono text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <Link href="/signup" className={pick ? "w-btn mt-8" : "w-btn w-btn--line mt-8"}>
        {id === "free" ? "Start free" : `Choose ${plan.name}`}
      </Link>
    </div>
  );
}

function Pricing(): ReactNode {
  return (
    <section id="pricing" className="w-rail">
      <div className="w-pad pt-24">
        <h2 className="w-h2">Pricing</h2>
        <p className="w-body mt-4">Start free. Pay monthly. Cancel any time.</p>
      </div>
      <div className="w-plans mt-12 grid border-t border-[var(--w-rule)] sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_IDS.map((id) => (
          <PlanColumn key={id} id={id} />
        ))}
      </div>
      <p className="w-pad w-caption border-t border-[var(--w-rule)] py-5">No card needed for the free plan.</p>
    </section>
  );
}

/* ---------- Everywhere ---------- */

interface Place {
  readonly icon: LucideIcon;
  readonly name: string;
  readonly text: string;
  readonly cta: string;
  readonly href: string;
  readonly code?: string;
}

const PLACES: readonly Place[] = [
  { icon: LayoutDashboard, name: "Web app", text: "Add a domain, prove you own it, and get your first findings in minutes.", cta: "Sign up free", href: "/signup" },
  { icon: Terminal, name: "API", text: "Start scans and pull findings from your own scripts and CI.", cta: "Read the API", href: "#api", code: "curl scanlantern.com/api/v1/scans" },
  { icon: Cpu, name: "Internal agent", text: "Run one small program on Linux or Windows to scan private networks.", cta: "Get the agent", href: "/signup" },
];

function Everywhere(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section">
        <h2 className="w-h2 max-w-2xl">Use ScanLantern everywhere.</h2>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {PLACES.map((place) => (
            <div key={place.name} className="w-grey flex flex-col p-6">
              <place.icon size={20} aria-hidden="true" />
              <h3 className="w-h3 mt-10">{place.name}</h3>
              <p className="w-body mt-2 flex-1">{place.text}</p>
              {place.code ? (
                <p className="w-mono mt-5 flex items-center justify-between gap-3 bg-white px-3 py-2.5 text-[12px]">
                  <span className="truncate">{place.code}</span>
                  <Copy size={13} aria-hidden="true" className="shrink-0 text-[var(--w-ink-3)]" />
                </p>
              ) : null}
              <Link href={place.href} className="w-btn mt-5 self-start">
                {place.cta}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- FAQ ---------- */

const FAQ = [
  { q: "Is it safe to scan my live site?", a: "Yes. Normal scans only read. Attack scans that send test payloads stay off until you turn them on for a target." },
  { q: "Can I scan sites I don't own?", a: "No. You prove you own a domain with a DNS record or a small file before we scan it. That stops anyone from using us against someone else." },
  { q: "What do I get when a scan finds something?", a: "A finding with what we saw, why it matters and plain steps to fix it. When the next scan stops seeing it, we mark it fixed." },
  { q: "Does it help with SOC 2?", a: "Yes. Paid plans can build an evidence pack with your scans, findings and fix dates to hand to your auditor." },
  { q: "Do you keep the files I scan?", a: "No. The file is deleted as soon as the scan ends. We keep the result and the file's hash." },
  { q: "Where do scans come from?", a: "From the IP addresses listed on our scanner page, so you can allowlist them in your firewall." },
] as const;

function Faq(): ReactNode {
  return (
    <section className="w-rail w-rail--cols">
      <div className="w-pad w-section grid gap-10 lg:grid-cols-[4fr_8fr]">
        <h2 className="w-h2">Questions</h2>
        <div className="w-faq w-rows">
          {FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <div className="w-body">{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const SECTIONS = [Hero, EngineStrip, Forgotten, Checks, ApiViewer, Features, Files, Metrics, Layers, TryIt, Pricing, Everywhere, Faq] as const;

export default function Home(): ReactNode {
  return (
    <SiteShell>
      <main>
        {SECTIONS.map((Section, index) => (
          <div key={Section.name}>
            {index > 0 ? <div className="w-sep" /> : null}
            <Section />
          </div>
        ))}
      </main>
    </SiteShell>
  );
}
