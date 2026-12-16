import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRight, Building2, Globe, Plus, Trash2, Users } from "lucide-react";
import { PAGE_ICON, SEVERITY_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Empty, Field, GradeBadge, Notice, SectionTitle, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
import { canManage, requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL, type Severity } from "@/lib/findings";
import { gradeFor } from "@/lib/grade";
import { planFor } from "@/lib/plans";
import { familyTargetCount, listClients, type ClientSummary } from "@/lib/teams";
import { createClient, removeClient, switchWorkspace } from "../team-actions";

export const metadata: Metadata = { title: "Clients" };

const OK_TEXT: Readonly<Record<string, string>> = {
  added: "Client workspace made. Open it to add its targets.",
  added_unsent: "Client workspace made, but the invite email didn't go out. Email sending isn't set up yet.",
  removed: "Client workspace removed, with all its targets and findings.",
};

/** The severities worth a number on a client's row. */
const SHOWN: readonly Severity[] = ["critical", "high", "medium"];

const SEVERITY_TEXT: Readonly<Record<Severity, string>> = { critical: "text-critical", high: "text-high", medium: "text-medium", low: "text-low", info: "text-info" };

/** The grade only depends on the worst open severity. */
const gradeOf = (client: ClientSummary): ReturnType<typeof gradeFor> => gradeFor(SEVERITIES.filter((severity) => client.open[severity] > 0));

function ClientRow({ client, owner }: { readonly client: ClientSummary; readonly owner: boolean }): ReactNode {
  return (
    <li className={`p-5 ${panelClass}`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        {client.targets ? (
          <GradeBadge grade={gradeOf(client)} />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-bg-6 text-fg-5" title="No targets yet" aria-label="No grade yet">
            <Globe size={18} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg-1">{client.name}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-4">
            <span className="inline-flex items-center gap-1.5"><Globe size={14} aria-hidden="true" />{client.targets} target{client.targets === 1 ? "" : "s"}</span>
            <span className="inline-flex items-center gap-1.5"><Users size={14} aria-hidden="true" />{client.people} client {client.people === 1 ? "person" : "people"}</span>
            <span>{client.lastScanAt ? `Last scan ${timeAgo(client.lastScanAt)}` : "Not scanned yet"}</span>
          </p>
        </div>
        <dl className="flex gap-5">
          {SHOWN.map((severity) => {
            const Icon = SEVERITY_ICON[severity];
            const count = client.open[severity];
            return (
              <div key={severity} className="min-w-14">
                <dt className="flex items-center gap-1 text-xs text-fg-4">
                  <Icon size={13} aria-hidden="true" className={count ? SEVERITY_TEXT[severity] : "text-fg-6"} />
                  {SEVERITY_LABEL[severity]}
                </dt>
                <dd className={`text-lg font-bold tabular-nums ${count ? "text-fg-1" : "text-fg-5"}`}>{count}</dd>
              </div>
            );
          })}
        </dl>
        <form action={switchWorkspace}>
          <input type="hidden" name="workspaceId" value={client.id} />
          <button type="submit" className={buttonClass("shade")}>
            Open
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
      </div>
      {owner ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-fg-4 hover:text-fg-2">Remove this client</summary>
          <form action={removeClient} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="clientId" value={client.id} />
            <Field label={`Type ${client.name} to remove it with all its targets, findings and reports`}>
              <input name="confirm" required autoComplete="off" className={inputClass} />
            </Field>
            <button type="submit" className={buttonClass("ghost")}>
              <Trash2 aria-hidden="true" />
              Remove for good
            </button>
          </form>
        </details>
      ) : null}
    </li>
  );
}

function NewClient(): ReactNode {
  return (
    <form action={createClient} className={`space-y-5 p-5 ${panelClass}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client name">
          <input name="name" required maxLength={80} placeholder="Bright Smiles Dental" className={inputClass} />
        </Field>
        <Field label="Client contact (optional)" hint="Gets a viewer invite, to see results and reports.">
          <input name="email" type="email" placeholder="office@brightsmiles.com" className={inputClass} />
        </Field>
      </div>
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Add client
      </button>
    </form>
  );
}

export default async function ClientsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  if (workspace.parentId) redirect("/app");
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const [clients, targets] = await Promise.all([listClients(workspace.id), familyTargetCount(workspace.id)]);
  const manage = canManage(workspace);
  return (
    <>
      <PageTitle title="Clients" icon={PAGE_ICON.clients}>
        Keep each client in a workspace of its own, with its own targets, findings, reports, alerts and people. Your team opens every client with the role it has here.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {plan.clients ? (
        <>
          <section id="clients" className="mb-12">
            <SectionTitle icon={Building2}>Your clients</SectionTitle>
            {clients.length ? (
              <ul className="space-y-3">
                {clients.map((client) => (
                  <ClientRow key={client.id} client={client} owner={workspace.role === "owner"} />
                ))}
              </ul>
            ) : (
              <Empty title="No clients yet" icon={Building2}>
                <p>Add your first client below. Then open it and add the domains and servers you look after for them.</p>
              </Empty>
            )}
            <p className="mt-3 text-sm text-fg-4">
              {clients.length} of {plan.clients} client workspaces. {targets} of {plan.maxTargets} targets used across all of them.
            </p>
          </section>
          {manage && clients.length < plan.clients ? (
            <section id="new">
              <SectionTitle icon={Plus}>Add a client</SectionTitle>
              <NewClient />
            </section>
          ) : null}
        </>
      ) : (
        <Notice kind="lamp">
          Client workspaces come with the MSP plan: one workspace per client, white-label reports, and your whole team in each. <Link href="/app/billing" className="sl-link">See plans</Link>
        </Notice>
      )}
    </>
  );
}
