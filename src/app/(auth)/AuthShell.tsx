import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, Notice } from "@/components/ui";

export function AuthShell({ title, error, children, footer }: { readonly title: string; readonly error?: string; readonly children: ReactNode; readonly footer?: ReactNode }): ReactNode {
  return (
    <div className="sl-grid-bg flex min-h-screen flex-col items-center px-5 py-12">
      <Link href="/" aria-label="ScanLantern home">
        <Logo />
      </Link>
      <main className="sl-card mt-10 w-full max-w-md">
        <h1 className="title-2 text-fg-1">{title}</h1>
        {error ? (
          <div className="mt-6">
            <Notice kind="error">{error}</Notice>
          </div>
        ) : null}
        <div className="mt-8">{children}</div>
      </main>
      {footer ? <div className="mt-6 text-sm text-fg-3">{footer}</div> : null}
    </div>
  );
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const param = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
