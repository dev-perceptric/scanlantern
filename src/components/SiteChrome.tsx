import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, buttonClass } from "./ui";

export function SiteHeader({ dark = false }: { readonly dark?: boolean }): ReactNode {
  const link = dark ? "text-white/80 hover:text-white" : "text-slate hover:text-ink";
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
      <Link href="/" aria-label="ScanLantern home">
        <Logo dark={dark} />
      </Link>
      <nav className="flex items-center gap-5 text-sm">
        <Link href="/#pricing" className={`hidden sm:inline ${link}`}>
          Pricing
        </Link>
        <Link href="/scanner" className={`hidden sm:inline ${link}`}>
          Our scanner
        </Link>
        <Link href="/login" className={link}>
          Log in
        </Link>
        <Link href="/signup" className={buttonClass(dark ? "lamp" : "primary")}>
          Sign up free
        </Link>
      </nav>
    </header>
  );
}

export function SiteFooter(): ReactNode {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-slate sm:flex-row sm:justify-between">
        <div>
          <Logo />
          <p className="mt-2 max-w-xs">Find the security holes on your websites and servers before someone else does.</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/scanner" className="hover:text-ink">
            Our scanner
          </Link>
          <Link href="/legal/terms" className="hover:text-ink">
            Terms
          </Link>
          <Link href="/legal/acceptable-use" className="hover:text-ink">
            Acceptable use
          </Link>
          <Link href="/legal/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <a href="mailto:abuse@scanlantern.com" className="hover:text-ink">
            Report abuse
          </a>
        </div>
      </div>
    </footer>
  );
}

export function PlainPage({ title, children }: { readonly title: string; readonly children: ReactNode }): ReactNode {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-6">
        <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
        <div className="prose-fix mt-8 space-y-4 text-[17px] leading-relaxed">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
