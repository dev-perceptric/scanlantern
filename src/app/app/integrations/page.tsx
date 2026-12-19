import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Activity, CircleCheck, CircleDot, Clock, ExternalLink, FolderInput, Globe, Hourglass, KeyRound, ListTodo, Plug, Settings2, SquareKanban, Ticket, Unplug, Zap, type LucideIcon } from "lucide-react";
import { Cell, Prop, Props, Section, Sheet, TitleCell, type Column } from "@/components/app/Kit";
import { PAGE_ICON } from "@/components/icons";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, Notice, buttonClass, inputClass, timeAgo } from "@/components/ui";
import { canManage, requireWorkspace } from "@/lib/auth";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/findings";
import { planFor } from "@/lib/plans";
import { MAX_BACKFILL, backfillCount, credentialsFor, linkStats, listLinks, type LinkStats, type TicketLink } from "@/lib/tickets";
import { TRACKER_KINDS, TRACKER_LABEL, TrackerError, jiraFor, trackerFor, type Choice, type TrackerKind } from "@/lib/trackers";
import { changeProject, connectTracker, disconnectTracker, pickProject, saveTicketSettings } from "../ticket-actions";

export const metadata: Metadata = { title: "Ticket sync" };

const OK_TEXT: Readonly<Record<string, string>> = {
  connected: "Connected. Now pick where tickets go.",
  project: "Saved. Now choose when tickets are made.",
  saved: "Saved. New findings that match now become tickets.",
  backfill: "Saved. Tickets for open findings are being made now, worst first.",
  change: "Pick a new place for tickets.",
  disconnected: "Disconnected. Tickets already made stay in the tracker.",
};

const KIND_ICON: Readonly<Record<TrackerKind, LucideIcon>> = { jira: SquareKanban, linear: ListTodo, github: CircleDot };

const PROJECT_WORD: Readonly<Record<TrackerKind, string>> = { jira: "project", linear: "team", github: "repository" };

const TOKEN_HELP: Readonly<Record<TrackerKind, { readonly label: string; readonly hint: string; readonly url: string; readonly where: string }>> = {
  jira: { label: "API token", hint: "Make one at id.atlassian.com, under Security, API tokens.", url: "https://id.atlassian.com/manage-profile/security/api-tokens", where: "Atlassian API tokens" },
  linear: { label: "Personal API key", hint: "In Linear: Settings, Security & access, Personal API keys.", url: "https://linear.app/settings/account/security", where: "Linear API keys" },
  github: {
    label: "Fine-grained token",
    hint: "Give it access to one repository, with Issues set to read and write. Metadata read comes with it.",
    url: "https://github.com/settings/personal-access-tokens/new",
    where: "New GitHub token",
  },
};

const fixedFor = (count: number): string => `${count} open ${count === 1 ? "finding" : "findings"}`;

function ConnectForm({ kind, again }: { readonly kind: TrackerKind; readonly again: boolean }): ReactNode {
  const help = TOKEN_HELP[kind];
  return (
    <form action={connectTracker} className="space-y-4">
      <input type="hidden" name="kind" value={kind} />
      <div className="grid gap-4 md:grid-cols-2">
        {kind === "jira" ? (
          <>
            <Field label="Jira site" hint="Like https://your-team.atlassian.net">
              <input name="site" required placeholder="https://your-team.atlassian.net" className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Atlassian account email" hint="The account the token belongs to. Tickets show it as the reporter.">
              <input name="account" type="email" required className={inputClass} autoComplete="off" />
            </Field>
          </>
        ) : null}
        <Field label={help.label} hint={help.hint}>
          <input name="token" type="password" required className={inputClass} autoComplete="off" spellCheck={false} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className={buttonClass(again ? "shade" : "primary")}>
          <Plug aria-hidden="true" />
          {again ? "Save new token" : `Connect ${TRACKER_LABEL[kind]}`}
        </button>
        <a href={help.url} target="_blank" rel="noreferrer" className="sl-link inline-flex items-center gap-1 text-sm">
          {help.where} <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
      <p className="text-sm text-fg-4">We check the token works before saving it, then store it encrypted. It's never shown again.</p>
    </form>
  );
}

/** Live from the tracker. Null with the reason when the call fails. */
async function choices(load: () => Promise<readonly Choice[]>): Promise<{ readonly list: readonly Choice[]; readonly error: string | null }> {
  try {
    return { list: await load(), error: null };
  } catch (error) {
    return { list: [], error: error instanceof TrackerError ? error.message : "We couldn't reach the tracker." };
  }
}

async function ProjectStep({ link }: { readonly link: TicketLink }): Promise<ReactNode> {
  const creds = await credentialsFor(link);
  const { list, error } = await choices(() => trackerFor(creds).projects());
  const word = PROJECT_WORD[link.kind];
  if (error) return <Notice kind="error">{error} Save a new token below to try again.</Notice>;
  if (!list.length) return <Notice kind="error">The token can't see any {word}. Give it access to one, then save it again below.</Notice>;
  return (
    <form action={pickProject} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="kind" value={link.kind} />
      <div className="flex-1">
        <Field label={`Make tickets in this ${word}`}>
          <select name="project" required className={inputClass} defaultValue={link.project ?? ""}>
            <option value="" disabled>
              Pick a {word}
            </option>
            {list.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <button type="submit" className={buttonClass("primary")}>
        Use this {word}
      </button>
    </form>
  );
}

function IssueTypeField({ types, current }: { readonly types: { readonly list: readonly Choice[]; readonly error: string | null }; readonly current: string | null }): ReactNode {
  if (types.error) return <Notice kind="error">{types.error}</Notice>;
  const fallback = types.list.find((type) => type.name === "Bug")?.id ?? types.list[0]?.id ?? "";
  return (
    <Field label="Issue type" hint="We check its create screen has no required fields we can't fill.">
      <select name="issueType" required className={inputClass} defaultValue={current ?? fallback}>
        {types.list.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

async function SettingsForm({ link, first }: { readonly link: TicketLink; readonly first: boolean }): Promise<ReactNode> {
  const jiraTypes = link.kind === "jira" && link.project ? await choices(async () => jiraFor(await credentialsFor(link)).issueTypes(link.project ?? "")) : null;
  const counts = await Promise.all(SEVERITIES.map(async (severity) => ({ severity, count: await backfillCount(link, severity) })));
  const waiting = counts.filter((item) => item.count > 0);
  return (
    <form action={saveTicketSettings} className="space-y-5">
      <input type="hidden" name="kind" value={link.kind} />
      {jiraTypes ? <IssueTypeField types={jiraTypes} current={link.issueType} /> : null}
      <fieldset>
        <legend className="sl-label mb-2">When to make tickets</legend>
        <div className="space-y-2 text-fg-2">
          <label className="flex items-start gap-2">
            <input type="radio" name="mode" value="auto" defaultChecked={link.mode === "auto"} className="mt-1" />
            <span>For every new finding at or above the level below, plus the Create ticket button.</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="mode" value="manual" defaultChecked={link.mode === "manual"} className="mt-1" />
            <span>Only when someone clicks Create ticket on a finding.</span>
          </label>
        </div>
      </fieldset>
      <Field label="Lowest severity" hint="New findings below this never become tickets on their own.">
        <select name="minSeverity" className={inputClass} defaultValue={link.minSeverity}>
          {SEVERITIES.map((severity) => (
            <option key={severity} value={severity}>
              {SEVERITY_LABEL[severity]}
              {severity === "info" ? "" : " and above"}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-start gap-2 text-fg-2">
        <input type="checkbox" name="includeEvidence" defaultChecked={link.includeEvidence} className="mt-1" />
        <span>
          Put the scan evidence in tickets.
          <span className="block text-sm text-fg-4">Off by default: evidence can hold things like server banners or leaked keys that more people can read in the tracker.</span>
        </span>
      </label>
      {waiting.length ? (
        <label className="flex items-start gap-2 text-fg-2">
          <input type="checkbox" name="backfill" className="mt-1" />
          <span>
            Also make tickets for findings that are open now, at the level above or worse.
            <span className="block text-sm text-fg-4">
              Without a ticket today: {waiting.map((item) => `${item.count} ${SEVERITY_LABEL[item.severity].toLowerCase()}`).join(", ")}. Up to {MAX_BACKFILL}, worst first. Leave this off to start with new findings only.
            </span>
          </span>
        </label>
      ) : null}
      <button type="submit" className={buttonClass(first ? "primary" : "shade")}>
        <Settings2 aria-hidden="true" />
        {first ? "Start syncing" : "Save settings"}
      </button>
    </form>
  );
}

function StatusChip({ link }: { readonly link: TicketLink }): ReactNode {
  if (link.status === "broken") return <span className="sl-chip sl-chip--critical">Paused</span>;
  if (link.status === "setup") return <span className="sl-chip sl-chip--lamp">Finish setup</span>;
  if (link.pausedUntil && link.pausedUntil > new Date()) return <span className="sl-chip sl-chip--high">Slowed down</span>;
  return <span className="sl-chip sl-chip--ok">Syncing</span>;
}

const madeText = (link: TicketLink): string =>
  link.mode === "auto" ? `${SEVERITY_LABEL[link.minSeverity]}${link.minSeverity === "info" ? "" : " and above"}, on their own` : "Only by the button";

function Connected({ link, stats, manage }: { readonly link: TicketLink; readonly stats: LinkStats; readonly manage: boolean }): ReactNode {
  const word = PROJECT_WORD[link.kind];
  return (
    <div className="space-y-4">
      {link.status === "broken" ? (
        <Notice kind="error">
          {link.lastError ?? "The tracker stopped accepting our calls."} Tickets wait in line until you save a working token{link.kind === "github" ? "" : " or pick a new " + word}. Nothing is lost.
        </Notice>
      ) : null}
      <Props>
        <Prop icon={FolderInput} label="Tickets go to">
          {link.projectName}
          {link.issueTypeName ? `, as ${link.issueTypeName}` : ""}
        </Prop>
        <Prop icon={Zap} label="Made">{madeText(link)}</Prop>
        <Prop icon={Ticket} label="Tickets">
          {stats.open} open, {stats.closed} closed by scans
        </Prop>
        <Prop icon={Hourglass} label="In line">
          {stats.queued} waiting{stats.failed ? `, ${stats.failed} failed this week` : ""}
        </Prop>
        {link.site ? (
          <Prop icon={Globe} label="Site">
            <span className="break-all">{link.site}, as {link.account}</span>
          </Prop>
        ) : null}
        <Prop icon={Clock} label="Connected">{timeAgo(link.createdAt)}</Prop>
      </Props>
      {manage ? (
        <div className="space-y-3">
          <details className="rounded-lg border border-line p-4">
            <summary className="flex cursor-pointer items-center gap-2 font-semibold text-fg-1">
              <Settings2 size={15} aria-hidden="true" /> Settings
            </summary>
            <div className="mt-4">
              <SettingsForm link={link} first={false} />
            </div>
          </details>
          <details className="rounded-lg border border-line p-4" open={link.status === "broken"}>
            <summary className="flex cursor-pointer items-center gap-2 font-semibold text-fg-1">
              <KeyRound size={15} aria-hidden="true" /> New token
            </summary>
            <div className="mt-4">
              <ConnectForm kind={link.kind} again />
            </div>
          </details>
          <div className="flex flex-wrap gap-3">
            <form action={changeProject}>
              <input type="hidden" name="kind" value={link.kind} />
              <button type="submit" className={buttonClass("outline")}>
                <FolderInput aria-hidden="true" />
                Pick another {word}
              </button>
            </form>
            <form action={disconnectTracker}>
              <input type="hidden" name="kind" value={link.kind} />
              <button type="submit" className={buttonClass("danger")}>
                <Unplug aria-hidden="true" />
                Disconnect
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface TrackerState {
  readonly kind: TrackerKind;
  readonly link: TicketLink | undefined;
  readonly stats: LinkStats | null;
}

function TrackerSection({ state, manage, allowed }: { readonly state: TrackerState; readonly manage: boolean; readonly allowed: boolean }): ReactNode {
  const { kind, link, stats } = state;
  return (
    <div className="mt-8 scroll-mt-24" id={kind}>
      <Section icon={KIND_ICON[kind]} title={TRACKER_LABEL[kind]} meta={link ? <StatusChip link={link} /> : <span className="sl-chip">Not connected</span>}>
        {cardBody(kind, link, stats, manage, allowed)}
      </Section>
    </div>
  );
}

function cardBody(kind: TrackerKind, link: TicketLink | undefined, stats: LinkStats | null, manage: boolean, allowed: boolean): ReactNode {
  if (!link) return manage && allowed ? <ConnectForm kind={kind} again={false} /> : <p className="text-sm text-fg-3">Not connected.</p>;
  if (link.status !== "setup" && stats) return <Connected link={link} stats={stats} manage={manage} />;
  if (!manage) return <p className="text-sm text-fg-3">An owner or admin is still setting this up.</p>;
  const step = link.project ? <SettingsForm link={link} first /> : <ProjectStep link={link} />;
  return (
    <div className="space-y-5">
      {link.project ? <p className="text-sm text-fg-3">Tickets go to {link.projectName}.</p> : null}
      {step}
      <details className="text-sm">
        <summary className="cursor-pointer text-fg-3">Use a different token, or disconnect</summary>
        <div className="mt-4 space-y-4">
          <ConnectForm kind={kind} again />
          <form action={disconnectTracker}>
            <input type="hidden" name="kind" value={kind} />
            <button type="submit" className={buttonClass("danger")}>
              <Unplug aria-hidden="true" />
              Disconnect
            </button>
          </form>
        </div>
      </details>
    </div>
  );
}

const TRACKER_COLUMNS: readonly Column[] = [
  { label: "Tracker", icon: Plug },
  { label: "Status", icon: Activity, width: "130px" },
  { label: "Tickets go to", icon: FolderInput },
  { label: "Open", icon: Ticket, align: "right", width: "90px" },
  { label: "Closed", icon: CircleCheck, align: "right", width: "90px" },
  { label: "Waiting", icon: Hourglass, align: "right", width: "90px" },
  { label: "Connected", icon: Clock, width: "130px" },
];

function TrackerRow({ state }: { readonly state: TrackerState }): ReactNode {
  const { kind, link, stats } = state;
  return (
    <tr>
      <TitleCell href={`#${kind}`} icon={KIND_ICON[kind]}>{TRACKER_LABEL[kind]}</TitleCell>
      <Cell>{link ? <StatusChip link={link} /> : <span className="sl-chip">Not connected</span>}</Cell>
      <Cell muted={!link?.projectName}>{link?.projectName ?? "–"}</Cell>
      <Cell num>{stats ? stats.open : "–"}</Cell>
      <Cell num>{stats ? stats.closed : "–"}</Cell>
      <Cell num>{stats ? stats.queued : "–"}</Cell>
      <Cell muted>{link ? timeAgo(link.createdAt) : "–"}</Cell>
    </tr>
  );
}

export default async function IntegrationsPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const { workspace } = await requireWorkspace();
  const raw = await searchParams;
  const plan = planFor(workspace.plan);
  const manage = canManage(workspace);
  const links = await listLinks(workspace.id);
  const states: readonly TrackerState[] = await Promise.all(
    TRACKER_KINDS.map(async (kind) => {
      const link = links.find((item) => item.kind === kind);
      return { kind, link, stats: link && link.status !== "setup" ? await linkStats(link.id) : null };
    }),
  );
  const count = Number(param(raw.count) ?? "0");
  const ok = param(raw.ok) === "backfill" && count ? `Saved. ${fixedFor(count)} are getting tickets now, worst first.` : OK_TEXT[param(raw.ok) ?? ""];
  return (
    <>
      <PageTitle title="Ticket sync" icon={PAGE_ICON.integrations}>
        Findings become tickets in Jira, Linear or GitHub, closed when a scan shows the fix and reopened if the problem comes back.
      </PageTitle>
      <Flash error={param(raw.error)} ok={ok} />
      {!plan.tickets ? (
        <div className="mb-8">
          <Notice kind="lamp">
            Ticket sync comes with paid plans. <Link href="/app/billing" className="sl-link">See plans</Link>
          </Notice>
        </div>
      ) : null}
      {plan.tickets && !manage ? (
        <div className="mb-8">
          <Notice kind="info">Only owners and admins can connect trackers. You can still make tickets from a finding once one is connected.</Notice>
        </div>
      ) : null}
      <Section icon={Plug} title="Trackers" meta={`${links.length} of ${TRACKER_KINDS.length} connected`}>
        <Sheet columns={TRACKER_COLUMNS} label="Trackers" minWidth="860px">
          {states.map((state) => (
            <TrackerRow key={state.kind} state={state} />
          ))}
        </Sheet>
        <p className="mt-3 text-[13px] text-fg-4">
          We never reopen a ticket someone closed by hand. If the problem is still there, we add one comment a week at most. Tickets someone deletes stay deleted.
        </p>
      </Section>
      {states.map((state) => (
        <TrackerSection key={state.kind} state={state} manage={manage} allowed={plan.tickets} />
      ))}
    </>
  );
}
