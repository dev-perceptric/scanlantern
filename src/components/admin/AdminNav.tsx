"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Building2, Gauge, Radar, ServerCog, ShieldAlert, type LucideIcon } from "lucide-react";

const LINKS: readonly { readonly href: string; readonly label: string; readonly icon: LucideIcon }[] = [
  { href: "/admin", label: "Overview", icon: Gauge },
  { href: "/admin/workspaces", label: "Workspaces", icon: Building2 },
  { href: "/admin/scans", label: "Scans", icon: Radar },
  { href: "/admin/abuse", label: "Abuse", icon: ShieldAlert },
  { href: "/admin/system", label: "System", icon: ServerCog },
];

const isCurrent = (pathname: string, href: string): boolean => pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));

/** The staff side nav. Same look as the app's, with the current page lit. */
export function AdminNav(): ReactNode {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" data-open="true" className="sl-side-nav">
      <div className="sl-side-group">
        <p className="sl-side-heading">Staff</p>
        {LINKS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isCurrent(pathname, href) ? "page" : undefined} className="sl-side-link">
            <Icon aria-hidden="true" strokeWidth={1.9} />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
