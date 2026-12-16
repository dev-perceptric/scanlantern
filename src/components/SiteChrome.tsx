import Link from "next/link";
import type { ReactNode } from "react";
import { EyeOff, FileText, Flag, LogIn, ScrollText, ShieldCheck, UserPlus } from "lucide-react";
import { ThemeToggle } from "./Theme";
import type { LucideIcon } from "./icons";
import { IconTile, Logo } from "./ui";

export function SiteHeader(): ReactNode {
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
      <Link href="/" aria-label="ScanLantern home" className="mr-auto">
        <Logo />
      </Link>
      <nav className="flex items-center gap-4 sm:gap-5">
        <Link href="/#pricing" className="sl-nav__link hidden sm:inline">
          Pricing
        </Link>
        <Link href="/scanner" className="sl-nav__link hidden sm:inline">
          Our scanner
        </Link>
        <span className="hidden md:block">
          <ThemeToggle compact />
        </span>
        <Link href="/login" className="sl-nav__link inline-flex items-center gap-1.5">
          <LogIn size={16} aria-hidden="true" />
          Log in
        </Link>
        <Link href="/signup" className="sl-btn sl-btn--beam sl-btn--compact">
          <UserPlus aria-hidden="true" />
          Sign up free
        </Link>
      </nav>
    </header>
  );
}

export function SiteFooter(): ReactNode {
  return (
    <footer className="bg-deep shadow-[0_-1px_0_var(--line)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:flex-row sm:justify-between">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-fg-4">Find the security holes on your websites and servers before someone else does.</p>
          <div className="mt-5">
            <ThemeToggle />
          </div>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-3 sm:max-w-md sm:justify-end">
          <Link href="/scanner" className="sl-nav__link inline-flex items-center gap-1.5">
            <ShieldCheck size={15} aria-hidden="true" />
            Our scanner
          </Link>
          <Link href="/legal/terms" className="sl-nav__link inline-flex items-center gap-1.5">
            <FileText size={15} aria-hidden="true" />
            Terms
          </Link>
          <Link href="/legal/acceptable-use" className="sl-nav__link inline-flex items-center gap-1.5">
            <ScrollText size={15} aria-hidden="true" />
            Acceptable use
          </Link>
          <Link href="/legal/privacy" className="sl-nav__link inline-flex items-center gap-1.5">
            <EyeOff size={15} aria-hidden="true" />
            Privacy
          </Link>
          <a href="mailto:abuse@scanlantern.com" className="sl-nav__link inline-flex items-center gap-1.5">
            <Flag size={15} aria-hidden="true" />
            Report abuse
          </a>
        </nav>
      </div>
    </footer>
  );
}

export function PlainPage({ title, icon, children }: { readonly title: string; readonly icon?: LucideIcon; readonly children: ReactNode }): ReactNode {
  return (
    <>
      <div className="sl-glow relative overflow-hidden [--glow-x:20%] [--glow-y:0%]">
        <div aria-hidden="true" className="sl-rings pointer-events-none absolute inset-0" />
        <div className="relative">
          <SiteHeader />
        </div>
      </div>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12">
        {icon ? (
          <div className="mb-6">
            <IconTile icon={icon} tone="lamp" size="l" />
          </div>
        ) : null}
        <h1 className="title-1 text-fg-1">{title}</h1>
        <div className="prose-fix mt-10 space-y-4 text-[17px] leading-relaxed text-fg-3 [&_h2]:text-fg-1 [&_strong]:text-fg-1">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
