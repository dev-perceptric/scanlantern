import type { ReactNode } from "react";
import { IconTile, Notice } from "../ui";
import type { LucideIcon } from "../icons";

/** Page header: icon, title, a line on what the page is for, and the page's actions on the right. */
export function PageTitle({ title, icon, children, action }: { readonly title: string; readonly icon?: LucideIcon; readonly children?: ReactNode; readonly action?: ReactNode }): ReactNode {
  return (
    <div className="mb-9 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex min-w-0 gap-4">
        {icon ? (
          <span className="mt-0.5 hidden sm:block">
            <IconTile icon={icon} tone="lamp" size="l" />
          </span>
        ) : null}
        <div className="min-w-0">
          <h1 className="title-2 break-words text-fg-1">{title}</h1>
          {children ? <div className="mt-2 max-w-2xl text-fg-3">{children}</div> : null}
        </div>
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-3">{action}</div> : null}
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
