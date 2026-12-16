"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { NAV_GROUPS } from "@/components/icons";

const isCurrent = (pathname: string, href: string): boolean => pathname === href || (href !== "/app" && pathname.startsWith(`${href}/`));

/** Side nav: grouped links with icons. The current page gets the lamp bar and a warm wash. */
export function AppNav({ hide = [] }: { readonly hide?: readonly string[] }): ReactNode {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:block md:overflow-visible md:px-0 md:pb-0">
      {NAV_GROUPS.map((group) => (
        <div key={group.heading} className="sl-side-group">
          <p className="sl-side-heading">{group.heading}</p>
          {group.items.filter((item) => !hide.includes(item.href)).map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isCurrent(pathname, href) ? "page" : undefined} className="sl-side-link">
              <Icon aria-hidden="true" strokeWidth={1.9} />
              {label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
