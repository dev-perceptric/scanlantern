// GET /api/v1/evidence lists the latest SOC 2 evidence packs.
// POST /api/v1/evidence makes one. Send {"months": 3|6|12} or {"start": "YYYY-MM-DD", "end": "YYYY-MM-DD"}. Then poll GET /api/v1/evidence/:id.
import type { NextResponse } from "next/server";
import { audit } from "@/lib/auth";
import { PERIOD_PRESETS, checkPeriod, getPack, listPacks, packJson, packUrl, presetPeriod, queuePack, type Period } from "@/lib/evidence";
import { HTTP, apiError, authenticate, badJson, jsonBody, ok } from "@/lib/public-api";

function noPlan(planName: string): NextResponse {
  return apiError(HTTP.forbidden, "plan", `The ${planName} plan doesn't include evidence packs. Upgrade to Starter or above.`);
}

/** The period from the body, or the error to send. */
function periodFrom(body: Readonly<Record<string, unknown>>): Period | NextResponse {
  if (body.months !== undefined) {
    const preset = PERIOD_PRESETS.find((months) => months === body.months);
    return preset ? presetPeriod(preset) : apiError(HTTP.badRequest, "bad_period", `months must be one of ${PERIOD_PRESETS.join(", ")}.`);
  }
  if (typeof body.start !== "string" || typeof body.end !== "string") return apiError(HTTP.badRequest, "bad_period", "Send months, or start and end as YYYY-MM-DD.");
  const checked = checkPeriod(body.start, body.end);
  return checked.ok ? checked.period : apiError(HTTP.badRequest, "bad_period", checked.error);
}

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  if (!caller.plan.evidence) return noPlan(caller.plan.name);
  const packs = await listPacks(caller.workspaceId);
  return ok({ data: packs.map((pack) => packJson(pack, packUrl(pack))) });
}

export async function POST(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  if (!caller.plan.evidence) return noPlan(caller.plan.name);
  const body = await jsonBody(request);
  if (!body) return badJson();
  const period = periodFrom(body);
  if (period instanceof Response) return period;
  const queued = await queuePack(caller.workspaceId, period, caller.userId, "api");
  if (!queued.ok) return apiError(queued.code === "busy" ? HTTP.conflict : HTTP.tooMany, queued.code, queued.error);
  await audit(caller.workspaceId, caller.userId, "evidence.build", { start: period.start, end: period.end, key: caller.keyId });
  const pack = await getPack(caller.workspaceId, queued.id);
  return ok({ data: pack ? packJson(pack, packUrl(pack)) : { id: queued.id, status: "queued" } }, HTTP.accepted);
}
