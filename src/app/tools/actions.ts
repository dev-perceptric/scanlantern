"use server";

import { redirect } from "next/navigation";
import { clientIp } from "@/lib/auth";
import { HostError, normalizeHost, rootDomain } from "@/lib/net";
import { isToolId, type ToolId } from "@/lib/tools/catalog";
import { runTool } from "@/lib/tools/run";
import { hostAllowed, recentSlug, saveResult, visitorLimit } from "@/lib/tools/store";

export interface ToolFormState {
  readonly error: string | null;
}

const MAX_INPUT = 300;

/** The email tool looks at the domain that sends mail, so "www.example.com" checks "example.com". */
const targetFor = (tool: ToolId, host: string): string => (tool === "email-security" ? rootDomain(host) : host);

async function check(tool: ToolId, input: string): Promise<string> {
  const host = targetFor(tool, normalizeHost(input));
  const cached = await recentSlug(tool, host);
  if (cached) return cached;
  if (!(await hostAllowed(host))) throw new HostError(`${host} has been checked a lot this hour. Try again later.`);
  return saveResult(await runTool(tool, host));
}

/** Runs a free tool and opens its share page. Errors come back as one plain sentence under the form. */
export async function runToolAction(_previous: ToolFormState, form: FormData): Promise<ToolFormState> {
  const tool = String(form.get("tool") ?? "");
  const input = String(form.get("host") ?? "").slice(0, MAX_INPUT);
  if (!isToolId(tool)) return { error: "That tool doesn't exist." };
  const limited = await visitorLimit(await clientIp());
  if (limited) return { error: limited };
  let slug: string;
  try {
    slug = await check(tool, input);
  } catch (error) {
    return { error: error instanceof HostError ? error.message : "We couldn't check that domain. Make sure it's spelled right and online." };
  }
  redirect(`/tools/${tool}/r/${slug}`);
}
