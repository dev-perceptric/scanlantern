import type { ReactNode } from "react";
import { Notice } from "../ui";

export function PageTitle({ title, children, action }: { readonly title: string; readonly children?: ReactNode; readonly action?: ReactNode }): ReactNode {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {children ? <div className="mt-1 text-slate">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function Flash({ error, ok }: { readonly error?: string; readonly ok?: string }): ReactNode {
  if (error) return <div className="mb-6"><Notice kind="error">{error}</Notice></div>;
  if (ok) return <div className="mb-6"><Notice kind="ok">{ok}</Notice></div>;
  return null;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export type IdParams = Promise<{ readonly id: string }>;

export const param = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
