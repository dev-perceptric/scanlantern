import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, Notice } from "@/components/ui";

export function AuthShell({ title, error, children, footer }: { readonly title: string; readonly error?: string; readonly children: ReactNode; readonly footer?: ReactNode }): ReactNode {
  return (
    <div className="beam flex min-h-screen flex-col items-center px-5 py-10">
      <Link href="/" aria-label="ScanLantern home">
        <Logo dark />
      </Link>
      <main className="mt-10 w-full max-w-md rounded-xl bg-white p-8 shadow-2xl">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {error ? (
          <div className="mt-4">
            <Notice kind="error">{error}</Notice>
          </div>
        ) : null}
        <div className="mt-6">{children}</div>
      </main>
      {footer ? <div className="mt-6 text-sm text-white/80">{footer}</div> : null}
    </div>
  );
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const param = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
