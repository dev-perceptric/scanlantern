import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Ban, BadgeCheck, Fingerprint, Gauge, Network, ShieldCheck, Swords, Waypoints } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PlainPage } from "@/components/SiteChrome";
import { ABUSE_EMAIL, SCANNER_AGENTS, scannerIps } from "@/lib/scanner-info";

export const metadata: Metadata = {
  title: "Our scanner",
  description: "The IP addresses and user agents ScanLantern scans from, how to allowlist them, and how to ask us to stop.",
};

// Read the IP list when the page is served, so a new scan server shows up without a rebuild.
export const dynamic = "force-dynamic";

function Heading({ icon: Icon, children }: { readonly icon: LucideIcon; readonly children: ReactNode }): ReactNode {
  return (
    <h2 className="title-3 flex items-center gap-3 pt-8">
      <Icon size={22} aria-hidden="true" className="text-lamp-ink" />
      {children}
    </h2>
  );
}

export default function ScannerPage(): ReactNode {
  const ips = scannerIps();
  return (
    <PlainPage title="Our scanner" icon={ShieldCheck}>
      <p>
        ScanLantern is a security scanner. Our customers use it to check websites and servers they own.
        If you saw traffic from one of the addresses below, or a user agent that starts with <code className="sl-code">ScanLantern</code>, it came from us.
      </p>

      <Heading icon={Network}>Where scans come from</Heading>
      <ul aria-label="Scanner IP addresses" className="space-y-2 pt-2">
        {ips.map((ip) => (
          <li key={ip}>
            <code className="sl-command select-all py-3 font-mono text-[22px] text-fg-1">{ip}</code>
          </li>
        ))}
      </ul>
      <p>
        Scripts can read the same list as JSON at <a className="sl-link font-semibold" href="/scanner/ips.json">/scanner/ips.json</a>.
        We add new addresses to this page before we scan from them.
      </p>

      <Heading icon={Fingerprint}>User agents</Heading>
      <div className="sl-card overflow-x-auto p-0">
        <table className="sl-table w-full text-left text-[15px]">
          <thead>
            <tr>
              <th scope="col">Used for</th>
              <th scope="col">User agent</th>
            </tr>
          </thead>
          <tbody>
            {SCANNER_AGENTS.map((agent) => (
              <tr key={agent.name}>
                <td className="align-top">
                  <strong>{agent.name}</strong>
                  <div className="text-[14px] text-fg-3">{agent.use}</div>
                </td>
                <td className="align-top"><code className="sl-code break-all">{agent.value}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Port scans and SSL checks open plain network connections, so they carry no user agent. Match them by IP address.</p>

      <Heading icon={Waypoints}>Allowlist us</Heading>
      <p>If your firewall, WAF or CDN blocks our scans, the results will miss problems. To let them through:</p>
      <ul className="list-disc space-y-2 pl-6 marker:text-lamp-ink">
        <li>Add the IP addresses above to the allow list of your firewall, WAF or CDN.</li>
        <li>Turn off rate limits and bot challenges for those addresses only.</li>
        <li>If you can only allow by header, match the user agent. Headers are easy to fake, so prefer the IP address.</li>
        <li>Remove the rule when you stop using ScanLantern.</li>
      </ul>

      <Heading icon={BadgeCheck}>We only scan what customers prove they own</Heading>
      <p>
        Before a full scan, the customer adds a DNS record or uploads a file to the site. They also confirm that they own it or have written permission to test it.
        We check that proof again every 30 days. If the proof is gone, scans stop.
      </p>

      <Heading icon={Gauge}>How the scanner behaves</Heading>
      <ul className="list-disc space-y-2 pl-6 marker:text-lamp-ink">
        <li>It finds open ports with normal connections. It does not flood or crash anything.</li>
        <li>It checks SSL settings and known flaws in safe mode by default.</li>
        <li>It limits how fast it sends requests, and it scans one host at a time per customer.</li>
        <li>It never scans private networks from our servers.</li>
      </ul>

      <Heading icon={Swords}>Attack tests are opt-in</Heading>
      <p>
        Some tests send attack-style input, like SQL injection or cross-site scripting payloads, to find flaws a passive scan misses.
        These are off by default. A customer can only turn them on for a target they have verified, on a paid plan, after they confirm in writing that they own the target and accept that the test may create test data.
      </p>

      <Heading icon={Network}>Internal agents</Heading>
      <p>
        Some customers run our agent inside their own network to scan private servers. That traffic comes from the customer&apos;s own machines, with the user agent <code className="sl-code">scanlantern-agent</code>.
        If you see it on a network you run, talk to the team that installed it.
      </p>

      <Heading icon={Ban}>Want it to stop?</Heading>
      <p>
        Email <a className="sl-link font-semibold" href={`mailto:${ABUSE_EMAIL}`}>{ABUSE_EMAIL}</a> with the IP address or domain and the time you saw the traffic.
        We block that target for all customers and reply within one business day.
      </p>
    </PlainPage>
  );
}
