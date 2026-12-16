"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, canManage, requireWorkspace } from "@/lib/auth";
import { sql } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { MAX_KEYS, createKey, isApiAccess } from "@/lib/public-api";
import { looksLikeId } from "@/lib/queries";
import { rotateCallbackSecret } from "@/lib/file-scans";

const PAGE = "/app/api";
const MAX_NAME = 80;

export interface KeyState {
  readonly key?: string;
  readonly name?: string;
  readonly error?: string;
}

/** Makes a key and hands it back once, to show on the page. It never goes in a URL or a log. */
export async function createApiKey(_previous: KeyState, form: FormData): Promise<KeyState> {
  const { user, workspace } = await requireWorkspace();
  if (!canManage(workspace)) return { error: "Only owners and admins can make API keys." };
  const plan = planFor(workspace.plan);
  if (!plan.api) return { error: `The ${plan.name} plan doesn't include the API.` };
  const name = String(form.get("name") ?? "").trim().slice(0, MAX_NAME);
  if (!name) return { error: "Give the key a name, like the tool that will use it." };
  const access = String(form.get("access") ?? "");
  if (!isApiAccess(access)) return { error: "Pick what the key can do." };
  const [{ count }] = await sql`select count(*)::int as count from api_keys where workspace_id = ${workspace.id} and revoked_at is null`;
  if (count >= MAX_KEYS) return { error: `A workspace keeps up to ${MAX_KEYS} keys. Revoke one first.` };
  const key = await createKey(workspace.id, name, access, user.id);
  await audit(workspace.id, user.id, "api.key_create", { name, access });
  revalidatePath(PAGE);
  return { key, name };
}

export async function revokeApiKey(form: FormData): Promise<void> {
  const { user, workspace } = await requireWorkspace();
  if (!canManage(workspace)) redirect(`${PAGE}?${new URLSearchParams({ error: "Only owners and admins can revoke API keys." }).toString()}`);
  const id = String(form.get("keyId") ?? "");
  const [row] = looksLikeId(id) ? await sql`update api_keys set revoked_at = now() where id = ${id} and workspace_id = ${workspace.id} and revoked_at is null returning name` : [];
  if (row) await audit(workspace.id, user.id, "api.key_revoke", { name: String(row.name) });
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=revoked`);
}

/** Makes a new callback signing secret. The old one stops working at once. */
export async function rotateCallbackSecretAction(): Promise<void> {
  const { user, workspace } = await requireWorkspace();
  if (!canManage(workspace)) redirect(`${PAGE}?${new URLSearchParams({ error: "Only owners and admins can change the signing secret." }).toString()}`);
  await rotateCallbackSecret(workspace.id);
  await audit(workspace.id, user.id, "api.callback_secret_rotate");
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=secret#files`);
}
