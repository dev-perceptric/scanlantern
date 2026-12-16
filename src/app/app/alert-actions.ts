"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkHookUrl } from "@/lib/alert-format";
import { ALERT_EVENTS, CHANNEL_LABEL, isChannelKind } from "@/lib/alert-types";
import { countChannels, queueDelivery, testEvent } from "@/lib/alerts";
import { audit, canEdit, rateLimit, requireWorkspace } from "@/lib/auth";
import { encrypt, randomToken } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { SEVERITIES } from "@/lib/findings";
import { HostError, resolvePublic } from "@/lib/net";
import { planFor } from "@/lib/plans";
import { looksLikeId } from "@/lib/queries";
import { parseTags } from "@/lib/risk";

const ALERTS = "/app/alerts";
const MAX_NAME = 80;
/** Test sends allowed per workspace each hour. */
const TESTS_PER_HOUR = 20;
const HOUR_SECONDS = 3600;
const SECRET_PREFIX = "whsec_";

function fail(error: string): never {
  redirect(`${ALERTS}?${new URLSearchParams({ error }).toString()}`);
}

const done = (ok: string): never => {
  revalidatePath(ALERTS);
  redirect(`${ALERTS}?ok=${ok}`);
};

async function editor(): Promise<{ readonly userId: string; readonly workspaceId: string; readonly plan: string }> {
  const { user, workspace } = await requireWorkspace();
  if (!canEdit(workspace)) fail("Your role can only view this workspace.");
  return { userId: user.id, workspaceId: workspace.id, plan: workspace.plan };
}

const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

/** Where the alerts go: an email address, or an encrypted URL and its host. */
interface Destination {
  readonly address: string | null;
  readonly urlSealed: string | null;
  readonly urlHost: string | null;
}

async function destinationFrom(kind: string, form: FormData): Promise<Destination> {
  if (kind === "email") {
    const email = z.email().safeParse(text(form, "address").toLowerCase());
    if (!email.success) fail("Use a real email address.");
    return { address: email.data, urlSealed: null, urlHost: null };
  }
  if (kind !== "slack" && kind !== "teams" && kind !== "webhook") fail("Pick where alerts go.");
  const checked = checkHookUrl(kind, text(form, "url"));
  if (!checked.ok) fail(checked.error);
  try {
    await resolvePublic(checked.host);
  } catch (error) {
    fail(error instanceof HostError ? `That URL can't be used: ${error.message}` : "We couldn't look up that URL's host. Check it and try again.");
  }
  return { address: null, urlSealed: encrypt(checked.url), urlHost: checked.host };
}

export async function createChannel(form: FormData): Promise<void> {
  const { userId, workspaceId, plan: planId } = await editor();
  const plan = planFor(planId);
  const kind = text(form, "kind");
  if (!isChannelKind(kind)) fail("Pick where alerts go.");
  if (!plan.alertKinds.includes(kind)) fail(`${CHANNEL_LABEL[kind]} alerts come with a bigger plan.`);
  if ((await countChannels(workspaceId)) >= plan.alertChannels) fail(`Your plan keeps up to ${plan.alertChannels} alert channels.`);
  const events = ALERT_EVENTS.filter((event) => form.getAll("events").includes(event));
  if (!events.length) fail("Pick at least one thing to be told about.");
  const minSeverity = SEVERITIES.find((severity) => severity === text(form, "minSeverity")) ?? "high";
  const [tag] = parseTags(text(form, "tag"));
  const destination = await destinationFrom(kind, form);
  const name = text(form, "name").slice(0, MAX_NAME) || `${CHANNEL_LABEL[kind]} alerts`;
  const secret = kind === "webhook" ? encrypt(`${SECRET_PREFIX}${randomToken()}`) : null;
  await sql`
    insert into alert_channels (workspace_id, kind, name, address, url_sealed, url_host, secret_sealed, events, min_severity, tag, created_by)
    values (${workspaceId}, ${kind}, ${name}, ${destination.address}, ${destination.urlSealed}, ${destination.urlHost}, ${secret}, ${events}, ${minSeverity}, ${tag ?? null}, ${userId})`;
  await audit(workspaceId, userId, "alert.channel_add", { kind });
  done("added");
}

async function ownChannel(form: FormData, workspaceId: string): Promise<string> {
  const id = text(form, "channelId");
  if (!looksLikeId(id)) fail("That channel is gone.");
  const [row] = await sql`select id from alert_channels where id = ${id} and workspace_id = ${workspaceId}`;
  if (!row) fail("That channel is gone.");
  return id;
}

export async function toggleChannel(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editor();
  const id = await ownChannel(form, workspaceId);
  const [row] = await sql`update alert_channels set enabled = not enabled where id = ${id} returning enabled`;
  await audit(workspaceId, userId, row.enabled ? "alert.channel_resume" : "alert.channel_pause");
  done(row.enabled ? "resumed" : "paused");
}

export async function removeChannel(form: FormData): Promise<void> {
  const { userId, workspaceId } = await editor();
  const id = await ownChannel(form, workspaceId);
  await sql`delete from alert_channels where id = ${id}`;
  await audit(workspaceId, userId, "alert.channel_remove");
  done("removed");
}

export async function sendTest(form: FormData): Promise<void> {
  const { workspaceId } = await editor();
  const id = await ownChannel(form, workspaceId);
  if (!(await rateLimit(`alert-test:${workspaceId}`, TESTS_PER_HOUR, HOUR_SECONDS))) fail("That's a lot of tests. Try again in an hour.");
  await queueDelivery(workspaceId, id, testEvent());
  done("tested");
}
