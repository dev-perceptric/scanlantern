"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { NAV_GROUPS, navLabelFor } from "@/components/icons";

const isCurrent = (pathname: string, href: string): boolean => pathname === href || (href !== "/app" && pathname.startsWith(`${href}/`));

/**
 * Side nav: grouped links with icons. The current page gets the lamp bar and a warm wash.
 * On phones it folds behind a button that names the current page, and closes after each move.
 */
export function AppNav({ hide = [] }: { readonly hide?: readonly string[] }): ReactNode {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <div className="px-5 pb-3 md:hidden">
        <button type="button" className="sl-btn w-full justify-between" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)}>
          <span>{navLabelFor(pathname)}</span>
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        </button>
      </div>
      <nav id="main-nav" aria-label="Main" data-open={open} className="sl-side-nav">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading || "main"} className="sl-side-group">
            {group.heading ? <p className="sl-side-heading">{group.heading}</p> : null}
            {group.items
              .filter((item) => !hide.includes(item.href))
              .map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} aria-current={isCurrent(pathname, href) ? "page" : undefined} className="sl-side-link">
                  <Icon aria-hidden="true" strokeWidth={1.9} />
                  {label}
                </Link>
              ))}
          </div>
        ))}
      </nav>
    </>
  );
}
