import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import type { LucideIcon } from "@/components/icons";
import { Logo, Notice } from "@/components/ui";

export function AuthShell({
  title,
  icon: Icon,
  error,
  ok,
  children,
  footer,
}: {
  readonly title: string;
  readonly icon?: LucideIcon;
  readonly error?: string;
  readonly ok?: string;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}): ReactNode {
  return (
    <div className="w-site w-auth flex min-h-screen flex-col">
      <header className="w-rail w-pad flex h-[76px] items-center justify-between">
        <Link href="/" aria-label="ScanLantern home">
          <Logo />
        </Link>
        <Link href="/" className="w-nav-text inline-flex items-center gap-2">
          <ArrowLeft size={14} aria-hidden="true" />
          Back to site
        </Link>
      </header>
      <div className="w-sep" />
      <main className="w-rail w-rail--cols flex-1">
        <div className="w-pad mx-auto max-w-[480px] pb-20 pt-16">
          {Icon ? (
            <p className="w-label mb-5 flex items-center gap-2">
              <Icon size={15} aria-hidden="true" />
              ScanLantern
            </p>
          ) : null}
          <h1 className="w-h2">{title}</h1>
          <div className="w-fig mt-10">
            <p className="w-fig__cap">{`[ ${title.toLowerCase()} ]`}</p>
            <div className="w-plate p-6 sm:p-8">
              {error ? (
                <div className="mb-6">
                  <Notice kind="error">{error}</Notice>
                </div>
              ) : null}
              {ok && !error ? (
                <div className="mb-6">
                  <Notice kind="ok">{ok}</Notice>
                </div>
              ) : null}
              {children}
            </div>
          </div>
          {footer ? <div className="w-body mt-6">{footer}</div> : null}
        </div>
      </main>
      <div className="w-sep" />
      <footer className="w-rail w-pad flex h-14 items-center justify-between">
        <p className="w-caption">© ScanLantern</p>
        <Link href="/legal/privacy" className="w-caption hover:text-[var(--w-ink)]">
          Privacy
        </Link>
      </footer>
    </div>
  );
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const param = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
