"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, canEdit, canManage, requireWorkspace, type Workspace } from "@/lib/auth";
import { SEVERITIES, type Severity } from "@/lib/findings";
import { planFor } from "@/lib/plans";
import { looksLikeId } from "@/lib/queries";
import { backfill, chooseProject, clearProject, createTicketNow, credentialsFor, disconnect, getLink, saveConnection, saveSettings, type TicketLink } from "@/lib/tickets";
import { SiteError, TRACKER_LABEL, TrackerError, isTrackerKind, jiraFor, normalizeSite, trackerFor, type TrackerKind } from "@/lib/trackers";

const PAGE = "/app/integrations";
const MAX_TOKEN = 1000;
const MAX_EMAIL = 254;

function fail(error: string, kind?: TrackerKind): never {
  redirect(`${PAGE}?${new URLSearchParams({ error }).toString()}${kind ? `#${kind}` : ""}`);
}

const done: (ok: string, kind: TrackerKind, extra?: Readonly<Record<string, string>>) => never = (ok, kind, extra = {}) => {
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams({ ok, ...extra }).toString()}#${kind}`);
};

const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

const trackerMessage = (error: unknown): string => {
  if (error instanceof TrackerError || error instanceof SiteError) return error.message;
  return "Something went wrong talking to the tracker. Try again.";
};

/** Owners and admins on a plan with ticket sync. Returns the workspace and the tracker kind from the form. */
async function managed(form: FormData): Promise<{ readonly userId: string; readonly workspace: Workspace; readonly kind: TrackerKind }> {
  const { user, workspace } = await requireWorkspace();
  const kind = text(form, "kind");
  if (!isTrackerKind(kind)) fail("Pick Jira, Linear or GitHub.");
  if (!canManage(workspace)) fail("Only owners and admins can connect trackers.", kind);
  const plan = planFor(workspace.plan);
  if (!plan.tickets) fail(`The ${plan.name} plan doesn't include ticket sync. Upgrade to Starter or above.`, kind);
  return { userId: user.id, workspace, kind };
}

async function linkOrFail(workspaceId: string, kind: TrackerKind): Promise<TicketLink> {
  const link = await getLink(workspaceId, kind);
  if (!link) fail(`Connect ${TRACKER_LABEL[kind]} first.`, kind);
  return link;
}

/** Saves a token only after it works: a list call must succeed first. */
export async function connectTracker(form: FormData): Promise<void> {
  const { userId, workspace, kind } = await managed(form);
  const token = text(form, "token").slice(0, MAX_TOKEN);
  if (!token) fail("Paste the token.", kind);
  const jira = kind === "jira";
  const account = jira ? text(form, "account").slice(0, MAX_EMAIL) : null;
  if (jira && !account?.includes("@")) fail("Enter the email of the Atlassian account the token belongs to.", kind);
  const site = jira ? siteOrFail(text(form, "site")) : null;
  try {
    await trackerFor({ kind, token, site, account, project: null, issueType: null }).projects();
  } catch (error) {
    fail(`${TRACKER_LABEL[kind]} didn't accept that. ${trackerMessage(error)}`, kind);
  }
  await saveConnection(workspace.id, kind, token, site, account, userId);
  await audit(workspace.id, userId, "tickets.connect", { kind, site });
  done("connected", kind);
}

function siteOrFail(input: string): string {
  try {
    return normalizeSite(input);
  } catch (error) {
    fail(trackerMessage(error), "jira");
  }
}

export async function pickProject(form: FormData): Promise<void> {
  const { userId, workspace, kind } = await managed(form);
  const link = await linkOrFail(workspace.id, kind);
  const project = text(form, "project");
  const choices = await trackerFor(await credentialsFor(link))
    .projects()
    .catch((error: unknown) => fail(trackerMessage(error), kind));
  const choice = choices.find((item) => item.id === project);
  if (!choice) fail("Pick one from the list.", kind);
  await chooseProject(link.id, choice.id, choice.name);
  await audit(workspace.id, userId, "tickets.project", { kind, project: choice.id });
  done("project", kind);
}

const severityFrom = (value: string): Severity => SEVERITIES.find((severity) => severity === value) ?? "high";

/** Jira only: the issue type must exist, and its create screen can't need fields we don't fill. */
async function jiraType(link: TicketLink, issueType: string): Promise<{ readonly id: string; readonly name: string }> {
  if (!link.project) fail("Pick a project first.", "jira");
  const jira = jiraFor(await credentialsFor(link));
  const types = await jira.issueTypes(link.project).catch((error: unknown) => fail(trackerMessage(error), "jira"));
  const type = types.find((item) => item.id === issueType);
  if (!type) fail("Pick an issue type from the list.", "jira");
  const blockers = await jira.blockers(link.project, type.id).catch((error: unknown) => fail(trackerMessage(error), "jira"));
  if (blockers.length) fail(`${type.name} issues in this project need fields we can't fill: ${blockers.join(", ")}. Pick another issue type, or make those fields optional in Jira.`, "jira");
  return type;
}

export async function saveTicketSettings(form: FormData): Promise<void> {
  const { userId, workspace, kind } = await managed(form);
  const link = await linkOrFail(workspace.id, kind);
  if (!link.project) fail("Pick a project first.", kind);
  const type = kind === "jira" ? await jiraType(link, text(form, "issueType")) : null;
  const minSeverity = severityFrom(text(form, "minSeverity"));
  await saveSettings(link.id, {
    mode: text(form, "mode") === "manual" ? "manual" : "auto",
    minSeverity,
    includeEvidence: form.get("includeEvidence") === "on",
    issueType: type?.id ?? null,
    issueTypeName: type?.name ?? null,
  });
  const queued = form.get("backfill") === "on" ? await backfill(link, minSeverity) : 0;
  await audit(workspace.id, userId, "tickets.settings", { kind, minSeverity, backfill: queued });
  done(queued ? "backfill" : "saved", kind, queued ? { count: String(queued) } : {});
}

/** Back to the project list. Tickets already made stay linked to their findings. */
export async function changeProject(form: FormData): Promise<void> {
  const { userId, workspace, kind } = await managed(form);
  const link = await linkOrFail(workspace.id, kind);
  await clearProject(link.id);
  await audit(workspace.id, userId, "tickets.change_project", { kind });
  done("change", kind);
}

export async function disconnectTracker(form: FormData): Promise<void> {
  const { userId, workspace, kind } = await managed(form);
  const link = await linkOrFail(workspace.id, kind);
  await disconnect(link.id);
  await audit(workspace.id, userId, "tickets.disconnect", { kind });
  done("disconnected", kind);
}

/** The "Create ticket" button on a finding. Members and up. */
export async function createTicket(form: FormData): Promise<void> {
  const { user, workspace } = await requireWorkspace();
  const findingId = text(form, "findingId");
  if (!looksLikeId(findingId)) redirect("/app/findings");
  const path = `/app/findings/${findingId}`;
  const back: (key: "ok" | "error", value: string) => never = (key, value) => {
    revalidatePath(path);
    redirect(`${path}?${new URLSearchParams({ [key]: value }).toString()}#tickets`);
  };
  const kind = text(form, "kind");
  if (!isTrackerKind(kind)) back("error", "Pick a tracker.");
  if (!canEdit(workspace)) back("error", "Viewers can't make tickets.");
  if (!planFor(workspace.plan).tickets) back("error", "Your plan doesn't include ticket sync.");
  const link = await getLink(workspace.id, kind);
  if (!link || link.status === "setup") back("error", `Finish connecting ${TRACKER_LABEL[kind]} first.`);
  const queued = await createTicketNow(link, findingId);
  if (!queued) back("error", "This finding already has a ticket there, or it isn't open.");
  await audit(workspace.id, user.id, "tickets.create", { kind, findingId });
  back("ok", "ticket");
}
