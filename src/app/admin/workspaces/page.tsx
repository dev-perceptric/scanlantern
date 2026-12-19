import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Ban, Building2, Clock, CreditCard, ExternalLink, Globe, Layers, Mail, Search, Users } from "lucide-react";
import { Cell, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { buttonClass, inputClass, timeAgo } from "@/components/ui";
import { ADMIN_ROWS, requireAdmin, searchWorkspaces, stripeLink, type AdminWorkspace } from "@/lib/admin";
import { planFor } from "@/lib/plans";

export const metadata: Metadata = { title: "Workspaces" };

const FILTERS = [
  { id: "all", label: "All" },
  { id: "paying", label: "Paying" },
  { id: "suspended", label: "Suspended" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];
const isFilter = (value: string): value is Filter => FILTERS.some((filter) => filter.id === value);

const COLUMNS: readonly Column[] = [
  { label: "Workspace", icon: Building2 },
  { label: "Owner", icon: Mail },
  { label: "Plan", icon: Layers, width: "150px" },
  { label: "Targets", icon: Globe, align: "right", width: "90px" },
  { label: "People", icon: Users, align: "right", width: "90px" },
  { label: "Last scan", icon: Clock, width: "130px" },
  { label: "Stripe", icon: CreditCard, align: "right", width: "90px" },
];

function PlanCell({ workspace }: { readonly workspace: AdminWorkspace }): ReactNode {
  if (workspace.suspendedAt) {
    return (
      <span className="sl-chip sl-chip--critical">
        <Ban aria-hidden="true" />
        Suspended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      {planFor(workspace.plan).name}
      {workspace.planOverride ? <span className="sl-chip">By hand</span> : null}
    </span>
  );
}

export default async function AdminWorkspaces({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  await requireAdmin();
  const query = await searchParams;
  const q = param(query.q) ?? "";
  const rawFilter = param(query.filter) ?? "all";
  const filter: Filter = isFilter(rawFilter) ? rawFilter : "all";
  const rows = await searchWorkspaces(q, filter);
  const none = q ? `Nothing matches "${q}".` : "No workspaces yet.";
  return (
    <>
      <PageTitle title="Workspaces" icon={Building2}>
        Search by workspace name or anyone's email. Shows up to {ADMIN_ROWS}, newest first.
      </PageTitle>
      <Flash error={param(query.error)} ok={param(query.ok)} />
      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Name or email" aria-label="Search workspaces" className={`${inputClass} max-w-sm`} />
        <input type="hidden" name="filter" value={filter} />
        <button type="submit" className={buttonClass("shade")}>
          <Search aria-hidden="true" />
          Search
        </button>
        <div className="ml-auto flex gap-1" role="group" aria-label="Show">
          {FILTERS.map((item) => (
            <Link
              key={item.id}
              href={`/admin/workspaces?${new URLSearchParams({ q, filter: item.id }).toString()}`}
              aria-current={item.id === filter ? "page" : undefined}
              className={`sl-btn sl-btn--compact ${item.id === filter ? "" : "sl-btn--ghost"}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </form>
      <Sheet columns={COLUMNS} label="Workspaces" minWidth="900px" empty={rows.length ? undefined : none}>
        {rows.map((workspace) => (
          <tr key={workspace.id}>
            <TitleCell href={`/admin/workspaces/${workspace.id}`} icon={Building2} sub={workspace.parentName ? `Client of ${workspace.parentName}` : `Joined ${timeAgo(workspace.createdAt)}`}>
              {workspace.name}
            </TitleCell>
            <Cell muted>{workspace.owner ?? "No owner"}</Cell>
            <Cell>
              <PlanCell workspace={workspace} />
            </Cell>
            <Cell num align="right">{workspace.targets}</Cell>
            <Cell num align="right">{workspace.members}</Cell>
            <Cell muted>{timeAgo(workspace.lastScanAt)}</Cell>
            <Cell align="right">
              {workspace.stripeCustomerId ? (
                <a href={stripeLink(workspace.stripeCustomerId)} target="_blank" rel="noreferrer" className="sl-link inline-flex items-center gap-1 text-xs">
                  Open
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : (
                <span className="text-xs text-fg-5">None</span>
              )}
            </Cell>
          </tr>
        ))}
      </Sheet>
    </>
  );
}
