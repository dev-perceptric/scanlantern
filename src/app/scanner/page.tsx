import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Ban, BadgeCheck, Gauge, ShieldCheck } from "lucide-react";
import { PlainPage } from "@/components/SiteChrome";

export const metadata: Metadata = { title: "Our scanner" };

export default function ScannerPage(): ReactNode {
  return (
    <PlainPage title="Our scanner" icon={ShieldCheck}>
      <p>
        If you saw traffic from <strong>149.56.19.140</strong> or a request with a user agent that starts with <code className="sl-code">ScanLantern</code>, it came from us.
        ScanLantern is a security scanner. Our customers use it to check websites and servers they own.
      </p>
      <h2 className="title-3 flex items-center gap-3 pt-6">
        <BadgeCheck size={22} aria-hidden="true" className="text-lamp-ink" />
        We only scan what customers prove they own
      </h2>
      <p>
        Before we run a full scan, the customer must add a DNS record or upload a file to the site. They must also agree that they own it or have written permission to test it.
        We check that proof again every 30 days. If the proof is gone, scans stop.
      </p>
      <h2 className="title-3 flex items-center gap-3 pt-6">
        <Gauge size={22} aria-hidden="true" className="text-lamp-ink" />
        How the scanner behaves
      </h2>
      <ul className="list-disc pl-6 marker:text-lamp-ink">
        <li>It looks for open ports with normal connections. It does not flood or crash anything.</li>
        <li>It checks SSL settings and known flaws in safe mode. Tests that could change data, slow a site down, or guess passwords are turned off.</li>
        <li>It limits how fast it sends requests, and it only scans one host at a time per customer.</li>
        <li>It never scans private networks.</li>
      </ul>
      <h2 className="title-3 flex items-center gap-3 pt-6">
        <Ban size={22} aria-hidden="true" className="text-lamp-ink" />
        Want it to stop?
      </h2>
      <p>
        Email <a className="sl-link font-semibold" href="mailto:abuse@scanlantern.com">abuse@scanlantern.com</a> with the IP address or domain and the time you saw the traffic.
        We block that target for all customers and reply within one business day.
      </p>
    </PlainPage>
  );
}
