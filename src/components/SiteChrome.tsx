import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "./icons";
import { Logo } from "./ui";

const NAV = [
  { href: "/#checks", label: "Product" },
  { href: "/#files", label: "File scanning" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/tools", label: "Free tools" },
] as const;

const FOOTER_GROUPS = [
  {
    title: "Product",
    links: [
      { href: "/#checks", label: "What we check" },
      { href: "/#files", label: "File scanning" },
      { href: "/#api", label: "API" },
      { href: "/#pricing", label: "Pricing" },
    ],
  },
  {
    title: "Free tools",
    links: [
      { href: "/tools/ssl-checker", label: "SSL checker" },
      { href: "/tools/email-security", label: "SPF, DKIM and DMARC" },
      { href: "/tools/security-headers", label: "Security headers" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/scanner", label: "Our scanner" },
      { href: "mailto:hello@scanlantern.com", label: "Contact" },
      { href: "mailto:abuse@scanlantern.com", label: "Report abuse" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/legal/terms", label: "Terms" },
      { href: "/legal/acceptable-use", label: "Acceptable use" },
      { href: "/legal/privacy", label: "Privacy" },
    ],
  },
] as const;

function Banner(): ReactNode {
  return (
    <div className="w-banner">
      <p className="mx-auto flex h-10 max-w-[1132px] items-center justify-center gap-2 px-6 text-center">
        <span className="hidden sm:inline">File scanning now takes files up to 2 GB.</span>
        <span className="sm:hidden">Files up to 2 GB.</span>
        <Link href="/#api">See the API</Link>
      </p>
    </div>
  );
}

export function SiteHeader(): ReactNode {
  return (
    <>
      <Banner />
      <header className="w-rail w-pad flex h-[76px] items-center gap-4">
        <Link href="/" aria-label="ScanLantern home" className="mr-auto">
          <Logo />
        </Link>
        <nav aria-label="Main" className="w-nav-pill hidden lg:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
        <Link href="/login" className="w-nav-text ml-2 hidden sm:inline">
          Log in
        </Link>
        <div className="w-nav-pill">
          <Link href="/#check" className="w-nav-cta hidden sm:inline-flex">
            Scan my site
          </Link>
          <Link href="/signup">Sign up free</Link>
        </div>
      </header>
      <div className="w-sep" />
    </>
  );
}

export function SiteFooter(): ReactNode {
  return (
    <footer>
      <div className="w-sep" />
      <div className="w-rail w-pad grid gap-12 py-16 md:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="w-small mt-4 max-w-xs">Find the security holes on your websites and servers before someone else does.</p>
        </div>
        {FOOTER_GROUPS.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <p className="w-label">{group.title}</p>
            <ul className="mt-4 space-y-2.5">
              {group.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="w-body hover:text-[#3a2fd0]">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="w-sep" />
      <div className="w-rail w-pad flex h-14 items-center justify-between">
        <p className="w-caption">© ScanLantern</p>
        <p className="w-caption">scanlantern.com</p>
      </div>
    </footer>
  );
}

/** The marketing frame: paper, rails, header and footer. */
export function SiteShell({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="w-site">
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}

export function PlainPage({ title, icon: Icon, children }: { readonly title: string; readonly icon?: LucideIcon; readonly children: ReactNode }): ReactNode {
  return (
    <SiteShell>
      <main className="w-rail w-rail--cols">
        <div className="w-pad mx-auto max-w-3xl pb-24 pt-20">
          {Icon ? (
            <p className="w-label mb-6 flex items-center gap-2">
              <Icon size={15} aria-hidden="true" />
              {title}
            </p>
          ) : null}
          <h1 className="w-display">{title}</h1>
          <div className="w-plain mt-12 space-y-4">{children}</div>
          <Link href="/signup" className="w-link mt-14">
            Sign up free
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </main>
    </SiteShell>
  );
}
