import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./ui";

export function SiteHeader(): ReactNode {
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
      <Link href="/" aria-label="ScanLantern home" className="mr-auto">
        <Logo />
      </Link>
      <nav className="flex items-center gap-5">
        <Link href="/#pricing" className="sl-nav__link hidden sm:inline">
          Pricing
        </Link>
        <Link href="/scanner" className="sl-nav__link hidden sm:inline">
          Our scanner
        </Link>
        <Link href="/login" className="sl-nav__link">
          Log in
        </Link>
        <Link href="/signup" className="sl-btn sl-btn--beam sl-btn--compact">
          Sign up free
        </Link>
      </nav>
    </header>
  );
}

export function SiteFooter(): ReactNode {
  return (
    <footer className="bg-deep shadow-[0_-1px_0_var(--bg-6)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:flex-row sm:justify-between">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-fg-4">Find the security holes on your websites and servers before someone else does.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-3 sm:max-w-md sm:justify-end">
          <Link href="/scanner" className="sl-nav__link">
            Our scanner
          </Link>
          <Link href="/legal/terms" className="sl-nav__link">
            Terms
          </Link>
          <Link href="/legal/acceptable-use" className="sl-nav__link">
            Acceptable use
          </Link>
          <Link href="/legal/privacy" className="sl-nav__link">
            Privacy
          </Link>
          <a href="mailto:abuse@scanlantern.com" className="sl-nav__link">
            Report abuse
          </a>
        </nav>
      </div>
    </footer>
  );
}

export function PlainPage({ title, children }: { readonly title: string; readonly children: ReactNode }): ReactNode {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12">
        <h1 className="title-1 text-fg-1">{title}</h1>
        <div className="prose-fix mt-10 space-y-4 text-[17px] leading-relaxed text-fg-3 [&_h2]:text-fg-1 [&_strong]:text-fg-1">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
