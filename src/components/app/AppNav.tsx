"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const NAV = [
  { href: "/app", label: "Overview" },
  { href: "/app/targets", label: "Targets" },
  { href: "/app/agents", label: "Agents" },
  { href: "/app/nessus", label: "Nessus" },
  { href: "/app/scans", label: "Scans" },
  { href: "/app/schedules", label: "Schedules" },
  { href: "/app/findings", label: "Findings" },
  { href: "/app/report", label: "Report" },
  { href: "/app/settings", label: "Settings" },
] as const;

const isCurrent = (pathname: string, href: string): boolean => (href === "/app" ? pathname === href : pathname.startsWith(href));

/** Side nav links: mono caps, fg-4, the current page in fg-1 with a lamp square. */
export function AppNav(): ReactNode {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
      {NAV.map((item) => {
        const current = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={`sl-label flex items-center gap-3 whitespace-nowrap rounded-sm px-3 py-2.5 transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:text-fg-1 hover:duration-0 ${current ? "bg-bg-6 text-fg-1" : ""}`}
          >
            <span className={`size-2 rounded-[2px] ${current ? "bg-lamp" : "bg-bg-4"}`} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
