"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, canManage, requireWorkspace } from "@/lib/auth";
import { PERIOD_PRESETS, checkPeriod, presetPeriod, queuePack, type Period } from "@/lib/evidence";
import { planFor } from "@/lib/plans";

const EVIDENCE = "/app/evidence";

function fail(error: string): never {
  redirect(`${EVIDENCE}?${new URLSearchParams({ error }).toString()}`);
}

const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

/** The period from the form: one of the presets, or two typed dates. */
function periodFrom(form: FormData): Period {
  const choice = text(form, "period");
  const preset = PERIOD_PRESETS.find((months) => String(months) === choice);
  if (preset) return presetPeriod(preset);
  if (choice !== "custom") fail("Pick a period.");
  const checked = checkPeriod(text(form, "start"), text(form, "end"));
  if (!checked.ok) fail(checked.error);
  return checked.period;
}

/** Queues a SOC 2 evidence pack. Owners and admins only: the pack lists who has access and every change made. */
export async function buildEvidencePack(form: FormData): Promise<void> {
  const { user, workspace } = await requireWorkspace();
  if (!canManage(workspace)) fail("Only owners and admins can make evidence packs, since they list who has access.");
  const plan = planFor(workspace.plan);
  if (!plan.evidence) fail(`The ${plan.name} plan doesn't include evidence packs. Upgrade to Starter or above.`);
  const period = periodFrom(form);
  const queued = await queuePack(workspace.id, period, user.id, "app");
  if (!queued.ok) fail(queued.error);
  await audit(workspace.id, user.id, "evidence.build", { start: period.start, end: period.end });
  revalidatePath(EVIDENCE);
  redirect(`${EVIDENCE}?ok=queued`);
}
