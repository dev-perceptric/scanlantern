"use client";

import { useRef, type ReactNode } from "react";
import { Building2, Check, ChevronsUpDown, CornerDownRight } from "lucide-react";
import { switchWorkspace } from "@/app/app/team-actions";

export interface WorkspaceChoice {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly isClient: boolean;
}

/** Below this many workspaces there is nothing to switch to. */
const MIN_TO_SWITCH = 2;
const initial = (name: string): string => (name.trim()[0] ?? "S").toUpperCase();

/** The workspace card at the top of the side nav. With more than one workspace it opens a list to switch between them. */
export function WorkspaceSwitcher({ current, choices, clientsLink }: { readonly current: WorkspaceChoice; readonly choices: readonly WorkspaceChoice[]; readonly clientsLink: boolean }): ReactNode {
  const ref = useRef<HTMLDetailsElement>(null);
  const card = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-lamp-soft font-bold text-lamp-ink" aria-hidden="true">
        {initial(current.name)}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold text-fg-1">{current.name}</span>
        <span className="block truncate text-xs text-fg-4">{current.detail}</span>
      </span>
    </>
  );
  if (choices.length < MIN_TO_SWITCH && !clientsLink) return <div className="flex min-w-0 items-center gap-3 rounded-md md:mt-6 md:bg-bg-7 md:p-2.5 md:contour">{card}</div>;
  return (
    <details ref={ref} className="group relative min-w-0 md:mt-6">
      <summary className="flex min-w-0 cursor-pointer list-none items-center gap-3 rounded-md md:bg-bg-7 md:p-2.5 md:contour [&::-webkit-details-marker]:hidden hover:bg-bg-6 focus-visible:outline-2 focus-visible:outline-lamp">
        {card}
        <ChevronsUpDown size={16} aria-hidden="true" className="shrink-0 text-fg-4" />
        <span className="sr-only">Switch workspace</span>
      </summary>
      <div className="absolute inset-x-0 top-full z-30 mt-2 max-h-[60vh] min-w-60 overflow-y-auto rounded-md bg-bg-7 p-1.5 shadow-xl contour">
        <p className="px-2.5 pb-1.5 pt-1 text-xs font-semibold text-fg-4">Workspaces</p>
        <ul>
          {choices.map((choice) => (
            <li key={choice.id}>
              <form action={switchWorkspace} onSubmit={() => ref.current?.removeAttribute("open")}>
                <input type="hidden" name="workspaceId" value={choice.id} />
                <button
                  type="submit"
                  aria-current={choice.id === current.id ? "true" : undefined}
                  className={`flex w-full items-center gap-2 rounded-sm py-2 pr-2.5 text-left text-sm hover:bg-bg-6 focus-visible:outline-2 focus-visible:outline-lamp ${choice.isClient ? "pl-5" : "pl-2.5"}`}
                >
                  {choice.isClient ? <CornerDownRight size={14} aria-hidden="true" className="shrink-0 text-fg-5" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-fg-1">{choice.name}</span>
                    <span className="block truncate text-xs text-fg-4">{choice.detail}</span>
                  </span>
                  {choice.id === current.id ? <Check size={16} aria-hidden="true" className="shrink-0 text-lamp" /> : null}
                </button>
              </form>
            </li>
          ))}
        </ul>
        {clientsLink ? (
          <a href="/app/clients" className="mt-1 flex items-center gap-2 rounded-sm px-2.5 py-2 text-sm font-semibold text-fg-2 shadow-[0_-1px_0_var(--line)] hover:bg-bg-6">
            <Building2 size={15} aria-hidden="true" />
            Manage clients
          </a>
        ) : null}
      </div>
    </details>
  );
}
