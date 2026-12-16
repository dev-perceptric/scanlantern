import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AgentCreator, InstallSteps } from "@/components/app/AgentSetup";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { CircleCheck, CircleDashed, CircleOff, Cpu, Download, FileCheck2, Lock, Network, PackageOpen, Plus, Sparkles, Terminal, Trash2 } from "lucide-react";
import { PAGE_ICON } from "@/components/icons";
import { ButtonLink, Empty, Field, IconTile, SectionTitle, buttonClass, inputClass, panelClass, rowsClass, timeAgo } from "@/components/ui";
import { AGENT_DOWNLOADS, MIN_PREFIX } from "@/lib/agent";
import { canEdit, requireWorkspace } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { planFor } from "@/lib/plans";
import { listAgents, type AgentRow } from "@/lib/queries";
import { addNetwork, removeAgent } from "../actions";

export const metadata: Metadata = { title: "Internal agents" };

const OK_TEXT: Readonly<Record<string, string>> = { removed: "Agent removed, with its networks and their findings." };

function AgentStatus({ agent }: { readonly agent: AgentRow }): ReactNode {
  if (agent.online) {
    return (
      <span className="sl-chip sl-chip--ok">
        <CircleCheck aria-hidden="true" />
        Online
      </span>
    );
  }
  if (agent.lastSeenAt) {
    return (
      <span className="sl-chip sl-chip--high">
        <CircleOff aria-hidden="true" />
        Offline
      </span>
    );
  }
  return (
    <span className="sl-chip sl-chip--lamp">
      <CircleDashed aria-hidden="true" />
      Not connected yet
    </span>
  );
}

function AgentItem({ agent, editable }: { readonly agent: AgentRow; readonly editable: boolean }): ReactNode {
  const about = [agent.hostname, agent.os, agent.version ? `v${agent.version}` : ""].filter(Boolean).join(", ");
  return (
    <li className="flex gap-4 px-5 py-4">
      <IconTile icon={Cpu} tone={agent.online ? "ok" : "default"} />
      <div className="min-w-0 flex-1 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-fg-1">{agent.name}</span>
        <AgentStatus agent={agent} />
        <span className="text-sm text-fg-4">{agent.lastSeenAt ? `Last check-in ${timeAgo(agent.lastSeenAt)}` : `Made ${timeAgo(agent.createdAt)}`}</span>
      </div>
      {about ? <p className="text-sm text-fg-3">Runs on {about}</p> : null}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Network size={15} aria-hidden="true" className="text-fg-4" />
        <span className="text-fg-4">Networks:</span>
        {agent.networks.length ? (
          agent.networks.map((item) => (
            <Link key={item.id} href={`/app/targets/${item.id}`} className="sl-chip font-mono hover:text-fg-1">
              {item.network}
            </Link>
          ))
        ) : (
          <span className="text-fg-3">none yet</span>
        )}
      </div>
      {editable ? (
        <form action={removeAgent}>
          <input type="hidden" name="agentId" value={agent.id} />
          <button type="submit" className="sl-link inline-flex items-center gap-1.5 text-sm text-critical">
            <Trash2 size={14} aria-hidden="true" />
            Remove agent, its networks and their findings
          </button>
        </form>
      ) : null}
      </div>
    </li>
  );
}

function NetworkForm({ agents }: { readonly agents: readonly AgentRow[] }): ReactNode {
  return (
    <form action={addNetwork} className={`space-y-5 p-6 sm:p-8 ${panelClass}`}>
      <Field label="Agent">
        <select name="agentId" required className={inputClass}>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Network" hint={`One address like 192.168.1.20, or a range up to /${MIN_PREFIX} like 192.168.1.0/24. Private addresses only.`}>
        <input name="network" required autoComplete="off" spellCheck={false} placeholder="192.168.1.0/24" className={`${inputClass} font-mono [font-variation-settings:normal]`} />
      </Field>
      <label className="flex gap-3 rounded-md bg-bg-6 p-4 text-sm text-fg-3">
        <input type="checkbox" name="consent" value="yes" required className="mt-1 size-4 shrink-0" />
        <FileCheck2 size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-lamp-ink" />
        <span>I own this network or have written permission to scan it. The agent will connect to every address in it.</span>
      </label>
      <button type="submit" className={buttonClass("primary")}>
        <Plus aria-hidden="true" />
        Add network and scan it
      </button>
    </form>
  );
}

export default async function AgentsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const { workspace } = await requireWorkspace();
  const plan = planFor(workspace.plan);
  const editable = canEdit(workspace);
  const agents = await listAgents(workspace.id);
  const baseUrl = appUrl("");
  return (
    <>
      <PageTitle title="Internal agents" icon={PAGE_ICON.agents}>
        Scan private networks from the inside. The agent runs on a computer in your network and only connects out to ScanLantern over HTTPS, so you
        don&apos;t open any ports.
      </PageTitle>
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      {plan.agents ? null : (
        <section className={`mb-10 p-6 sm:p-8 ${panelClass}`}>
          <SectionTitle icon={Lock}>Paid plans only</SectionTitle>
          <p className="text-fg-3">Internal agents come with paid plans: 1 on Starter, 5 on Pro and 25 on MSP.</p>
          <div className="mt-4">
            <ButtonLink href="/#pricing" kind="shade" icon={Sparkles}>
              See plans
            </ButtonLink>
          </div>
        </section>
      )}

      <section className="mb-10">
        <SectionTitle icon={Cpu}>Your agents</SectionTitle>
        {agents.length ? (
          <ul className={rowsClass}>
            {agents.map((agent) => (
              <AgentItem key={agent.id} agent={agent} editable={editable} />
            ))}
          </ul>
        ) : (
          <Empty title="No agents yet" icon={Cpu}>
            Make one below, then install it on a computer that stays on inside your network.
          </Empty>
        )}
      </section>

      {editable && agents.length ? (
        <section className="mb-10">
          <SectionTitle icon={Network}>Add a network to scan</SectionTitle>
          <NetworkForm agents={agents} />
        </section>
      ) : null}

      {editable ? (
        <section className="mb-10 grid gap-10 lg:grid-cols-2">
          <div className={`p-6 sm:p-8 ${panelClass}`}>
            <SectionTitle icon={PackageOpen}>Make an agent</SectionTitle>
            <p className="mb-5 text-sm text-fg-3">
              {plan.agents ? `Your ${plan.name} plan includes ${plan.agents} agent${plan.agents === 1 ? "" : "s"}.` : "Upgrade to make agents."}
            </p>
            <AgentCreator baseUrl={baseUrl} disabled={!plan.agents} />
          </div>
          <div className={`p-6 sm:p-8 ${panelClass}`}>
            <SectionTitle icon={Terminal}>Install</SectionTitle>
            <p className="mb-5 text-sm text-fg-3">
              Any computer that stays on works: a server, a small PC or a Raspberry Pi. It needs about 20 MB of memory. Use your agent&apos;s token in place of
              YOUR_TOKEN.
            </p>
            <InstallSteps baseUrl={baseUrl} token="YOUR_TOKEN" />
            <p className="sl-label mb-2 mt-6 flex items-center gap-2">
              <Download size={15} aria-hidden="true" />
              Downloads
            </p>
            <ul className="space-y-1 text-sm">
              {AGENT_DOWNLOADS.map((item) => (
                <li key={item.file}>
                  <a href={`/downloads/agent/${item.file}`} className="sl-link">
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <a href="/downloads/agent/SHA256SUMS" className="sl-link">
                  SHA-256 checksums
                </a>
              </li>
            </ul>
          </div>
        </section>
      ) : null}
    </>
  );
}
