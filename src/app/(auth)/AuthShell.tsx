import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/Theme";
import type { LucideIcon } from "@/components/icons";
import { IconTile, Logo, Notice } from "@/components/ui";

export function AuthShell({
  title,
  icon,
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
    <div className="sl-glow relative flex min-h-screen flex-col items-center overflow-hidden bg-[var(--ground-deep)] px-5 py-10 [--glow-x:50%] [--glow-y:0%]">
      <div aria-hidden="true" className="sl-rings pointer-events-none absolute inset-0" />
      <div className="relative flex w-full max-w-md items-center justify-between">
        <Link href="/" aria-label="ScanLantern home">
          <Logo />
        </Link>
        <ThemeToggle compact />
      </div>
      <main className="sl-card relative mt-12 w-full max-w-md shadow-[var(--contour),var(--lift)]">
        {icon ? (
          <div className="mb-5">
            <IconTile icon={icon} tone="lamp" size="l" />
          </div>
        ) : null}
        <h1 className="title-2 text-fg-1">{title}</h1>
        {error ? (
          <div className="mt-6">
            <Notice kind="error">{error}</Notice>
          </div>
        ) : null}
        {ok && !error ? (
          <div className="mt-6">
            <Notice kind="ok">{ok}</Notice>
          </div>
        ) : null}
        <div className="mt-8">{children}</div>
      </main>
      {footer ? <div className="relative mt-6 text-sm text-fg-3">{footer}</div> : null}
    </div>
  );
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const param = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
