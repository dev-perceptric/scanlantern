import type { ReactNode } from "react";
import { Notice } from "../ui";
import type { LucideIcon } from "../icons";

/** Page header, the same size on every screen: icon, title, one short line, and the actions on the right. */
export function PageTitle({ title, icon: Icon, children, action }: { readonly title: string; readonly icon?: LucideIcon; readonly children?: ReactNode; readonly action?: ReactNode }): ReactNode {
  return (
    <header className="sl-page-head">
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <span className="sl-page-head__icon mt-px" aria-hidden="true">
            <Icon size={16} strokeWidth={2} />
          </span>
        ) : null}
        <div className="min-w-0">
          <h1>{title}</h1>
          {children ? <div className="sl-page-head__lead">{children}</div> : null}
        </div>
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2.5">{action}</div> : null}
    </header>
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
