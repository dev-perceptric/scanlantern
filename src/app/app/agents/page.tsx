import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AgentCreator, InstallSteps } from "@/components/app/AgentSetup";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Activity, ArrowUpRight, CircleCheck, CircleDashed, CircleOff, Clock, Cpu, DoorClosed, Download, FileCheck2, Fingerprint, Lock, MemoryStick, Monitor, MoreHorizontal, Network, PackageOpen, Plus, Server, Sparkles, Terminal, Trash2 } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { ButtonLink, Empty, Field, Notice, buttonClass, inputClass, panelClass, timeAgo } from "@/components/ui";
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

const AGENT_COLUMNS: readonly Column[] = [
  { label: "Agent", icon: Cpu },
  { label: "Status", icon: Activity, width: "170px" },
  { label: "Networks", icon: Network },
  { label: "Last check-in", icon: Clock, width: "130px" },
];
const ACTION_COLUMN: Column = { label: "Actions", icon: MoreHorizontal, align: "right", width: "120px" };

function AgentRowView({ agent, editable }: { readonly agent: AgentRow; readonly editable: boolean }): ReactNode {
  const about = [agent.hostname, agent.os, agent.version ? `v${agent.version}` : ""].filter(Boolean).join(", ");
  return (
    <tr>
      <TitleCell icon={Cpu} sub={about || undefined}>
        {agent.name}
      </TitleCell>
      <Cell>
        <AgentStatus agent={agent} />
      </Cell>
      <Cell>
        {agent.networks.length ? (
          <span className="flex flex-wrap gap-1">
            {agent.networks.map((item) => (
              <Link key={item.id} href={`/app/targets/${item.id}`} className="sl-chip font-mono hover:text-fg-1">
                {item.network}
              </Link>
            ))}
          </span>
        ) : (
          <span className="text-fg-4">None yet</span>
        )}
      </Cell>
      <Cell muted>{agent.lastSeenAt ? timeAgo(agent.lastSeenAt) : `Made ${timeAgo(agent.createdAt)}`}</Cell>
      {editable ? (
        <Cell align="right">
          <form action={removeAgent}>
            <input type="hidden" name="agentId" value={agent.id} />
            <button type="submit" title="Remove agent, its networks and their findings" className={`${buttonClass("ghost")} text-critical`}>
              <Trash2 aria-hidden="true" />
              Remove
            </button>
          </form>
        </Cell>
      ) : null}
    </tr>
  );
}

function NetworkForm({ agents }: { readonly agents: readonly AgentRow[] }): ReactNode {
  return (
    <form action={addNetwork} className={`grid gap-5 p-5 md:grid-cols-2 ${panelClass}`}>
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
      <label className="flex gap-3 rounded-md bg-bg-6 p-4 text-sm text-fg-3 md:col-span-2">
        <input type="checkbox" name="consent" value="yes" required className="mt-1 size-4 shrink-0" />
        <FileCheck2 size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-lamp-ink" />
        <span>I own this network or have written permission to scan it. The agent will connect to every address in it.</span>
      </label>
      <div className="md:col-span-2">
        <button type="submit" className={buttonClass("primary")}>
          <Plus aria-hidden="true" />
          Add network and scan it
        </button>
      </div>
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
      <PageTitle title="Internal agents" icon={PAGE_ICON.agents} action={plan.agents ? undefined : <ButtonLink href="/#pricing" kind="shade" icon={Sparkles}>See plans</ButtonLink>}>
        Scan private networks from the inside. The agent only connects out over HTTPS, so you open no ports.
      </PageTitle>
      <Flash error={param(query.error)} ok={OK_TEXT[param(query.ok) ?? ""]} />
      {plan.agents ? null : (
        <div className="mb-8">
          <Notice kind="lamp">
            <span className="inline-flex items-center gap-1.5"><Lock size={14} aria-hidden="true" />Internal agents come with paid plans: 1 on Starter, 5 on Pro and 25 on MSP.</span>
          </Notice>
        </div>
      )}

      <Section icon={Cpu} title="Your agents" meta={plan.agents ? `${agents.length} of ${plan.agents}` : undefined}>
        {agents.length ? (
          <Sheet columns={editable ? [...AGENT_COLUMNS, ACTION_COLUMN] : AGENT_COLUMNS} label="Agents" minWidth="820px">
            {agents.map((agent) => (
              <AgentRowView key={agent.id} agent={agent} editable={editable} />
            ))}
          </Sheet>
        ) : (
          <Empty title="No agents yet" icon={Cpu}>
            Make one below, then install it on a computer that stays on inside your network.
          </Empty>
        )}
      </Section>

      {editable && agents.length ? (
        <div className="mt-8">
          <Section icon={Network} title="Add a network to scan">
            <NetworkForm agents={agents} />
          </Section>
        </div>
      ) : null}

      {editable ? (
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <Section icon={PackageOpen} title="Make an agent" meta={plan.agents ? `${plan.name} plan: ${plan.agents} agent${plan.agents === 1 ? "" : "s"}` : "Upgrade to make agents"}>
              <div className={`p-5 ${panelClass}`}>
                <AgentCreator baseUrl={baseUrl} disabled={!plan.agents} />
              </div>
            </Section>
            <div className="mt-8">
              <Section icon={Terminal} title="Install" meta="Use your token in place of YOUR_TOKEN">
                <div className={`p-5 ${panelClass}`}>
                  <InstallSteps baseUrl={baseUrl} token="YOUR_TOKEN" />
                </div>
              </Section>
            </div>
          </div>
          <div>
            <Section icon={Server} title="What it needs">
              <Props>
                <Prop icon={Monitor} label="Computer">A server, small PC or Raspberry Pi that stays on</Prop>
                <Prop icon={MemoryStick} label="Memory">About 20 MB</Prop>
                <Prop icon={ArrowUpRight} label="Network">HTTPS out to ScanLantern</Prop>
                <Prop icon={DoorClosed} label="Open ports">None</Prop>
              </Props>
            </Section>
            <div className="mt-8">
              <Section icon={Download} title="Downloads">
                <Props>
                  {AGENT_DOWNLOADS.map((item) => (
                    <Prop key={item.file} icon={Download} label={item.label}>
                      <a href={`/downloads/agent/${item.file}`} className="sl-link">
                        Download
                      </a>
                    </Prop>
                  ))}
                  <Prop icon={Fingerprint} label="Checksums">
                    <a href="/downloads/agent/SHA256SUMS" className="sl-link">
                      SHA-256
                    </a>
                  </Prop>
                </Props>
              </Section>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
