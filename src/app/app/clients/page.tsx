import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRight, Award, Building2, Clock, Globe, MoreHorizontal, Plus, Trash2, Users } from "lucide-react";
import { Cell, Section, Sheet, StatStrip, TitleCell, type Column, type StatItem } from "@/components/app/Kit";
import { PAGE_ICON, SEVERITY_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { ButtonLink, Empty, Field, GradeBadge, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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

const SEVERITY_COLUMNS: readonly Column[] = SHOWN.map((severity) => ({ label: SEVERITY_LABEL[severity], icon: SEVERITY_ICON[severity], align: "right", width: "96px" }));

const CLIENT_COLUMNS: readonly Column[] = [
  { label: "Client", icon: Building2 },
  { label: "Grade", icon: Award, align: "center", width: "76px" },
  { label: "Targets", icon: Globe, align: "right", width: "92px" },
  { label: "People", icon: Users, align: "right", width: "88px" },
  ...SEVERITY_COLUMNS,
  { label: "Last scan", icon: Clock, width: "130px" },
  { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" },
];

function RemoveClient({ client }: { readonly client: ClientSummary }): ReactNode {
  return (
    <details className="relative inline-block text-left">
      <summary className={`${buttonClass("ghost")} cursor-pointer list-none`} aria-label={`Remove ${client.name}`} title="Remove this client">
        <Trash2 aria-hidden="true" />
      </summary>
      <form action={removeClient} className={`absolute right-0 z-10 mt-2 w-80 space-y-3 p-4 ${panelClass}`}>
        <input type="hidden" name="clientId" value={client.id} />
        <Field label={`Type ${client.name} to remove it with all its targets, findings and reports`}>
          <input name="confirm" required autoComplete="off" className={inputClass} />
        </Field>
        <button type="submit" className={buttonClass("danger")}>
          <Trash2 aria-hidden="true" />
          Remove for good
        </button>
      </form>
    </details>
  );
}

function ClientRow({ client, owner }: { readonly client: ClientSummary; readonly owner: boolean }): ReactNode {
  return (
    <tr>
      <TitleCell icon={Building2}>{client.name}</TitleCell>
      <Cell align="center">
        {client.targets ? <GradeBadge grade={gradeOf(client)} /> : <span className="text-fg-5" title="No targets yet" aria-label="No grade yet">–</span>}
      </Cell>
      <Cell num>{client.targets}</Cell>
      <Cell num>{client.people}</Cell>
      {SHOWN.map((severity) => {
        const count = client.open[severity];
        return (
          <Cell key={severity} num>
            <span className={count ? SEVERITY_TEXT[severity] : "text-fg-5"}>{count}</span>
          </Cell>
        );
      })}
      <Cell muted>{client.lastScanAt ? timeAgo(client.lastScanAt) : "Not yet"}</Cell>
      <Cell align="right">
        <span className="inline-flex items-center gap-1.5">
          <form action={switchWorkspace}>
            <input type="hidden" name="workspaceId" value={client.id} />
            <button type="submit" className={buttonClass("shade")}>
              Open
              <ArrowRight aria-hidden="true" />
            </button>
          </form>
          {owner ? <RemoveClient client={client} /> : null}
        </span>
      </Cell>
    </tr>
  );
}

function NewClient(): ReactNode {
  return (
    <form action={createClient} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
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

const sumOpen = (clients: readonly ClientSummary[], severity: Severity): number => clients.reduce((total, client) => total + client.open[severity], 0);

export default async function ClientsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  if (workspace.parentId) redirect("/app");
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const [clients, targets] = await Promise.all([listClients(workspace.id), familyTargetCount(workspace.id)]);
  const manage = canManage(workspace);
  const canAdd = manage && clients.length < plan.clients;
  const stats: readonly StatItem[] = [
    { label: "Client workspaces", value: `${clients.length} of ${plan.clients}`, icon: Building2 },
    { label: "Targets used", value: `${targets} of ${plan.maxTargets}`, icon: Globe, sub: "Across all clients" },
    { label: "Critical", value: sumOpen(clients, "critical"), icon: SEVERITY_ICON.critical, tone: "critical" },
    { label: "High", value: sumOpen(clients, "high"), icon: SEVERITY_ICON.high, tone: "high" },
    { label: "Medium", value: sumOpen(clients, "medium"), icon: SEVERITY_ICON.medium, tone: "medium" },
  ];
  return (
    <>
      <PageTitle
        title="Clients"
        icon={PAGE_ICON.clients}
        action={plan.clients && canAdd ? <ButtonLink href="#new" icon={Plus}>Add a client</ButtonLink> : undefined}
      >
        Each client gets its own workspace, and your team opens it with the role it has here.
      </PageTitle>
      <Flash error={param(raw.error)} ok={OK_TEXT[param(raw.ok) ?? ""]} />
      {plan.clients ? (
        <>
          <StatStrip items={stats} />
          <div className="mt-8">
            <Section id="clients" icon={Building2} title="Your clients" meta={`${clients.length} of ${plan.clients}`}>
              <Sheet
                columns={CLIENT_COLUMNS}
                label="Your clients"
                minWidth="980px"
                empty={clients.length ? undefined : <Empty title="No clients yet" icon={Building2}><p>Add your first client below, then add the domains you look after for them.</p></Empty>}
              >
                {clients.map((client) => (
                  <ClientRow key={client.id} client={client} owner={workspace.role === "owner"} />
                ))}
              </Sheet>
            </Section>
          </div>
          {canAdd ? (
            <div className="mt-8">
              <Section id="new" icon={Plus} title="Add a client">
                <NewClient />
              </Section>
            </div>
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
