// POST /api/mobile/v1/findings/:id/status: { status, note } sets a finding to open, accepted or false_positive.
import type { NextResponse } from "next/server";
import { HELD_BY_RULE_TEXT, changeFindingStatus } from "@/lib/finding-ops";
import { mobileCaller } from "@/lib/mobile-api";
import { findingDetail } from "@/lib/mobile-data";
import { HTTP, apiError, badJson, jsonBody, notFound, ok } from "@/lib/public-api";

export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "write");
  if (!("workspace" in caller)) return caller;
  const body = await jsonBody(request);
  if (!body) return badJson();
  const { id } = await params;
  const change = await changeFindingStatus({
    workspaceId: caller.workspace.id,
    userId: caller.session.user.id,
    findingId: id,
    status: String(body.status ?? ""),
    note: typeof body.note === "string" ? body.note : "",
  });
  if (change.ok) return ok({ data: await findingDetail(caller, id) });
  if (change.reason === "not_found") return notFound("finding");
  if (change.reason === "held_by_rule") return apiError(HTTP.conflict, "held_by_rule", HELD_BY_RULE_TEXT);
  return apiError(HTTP.badRequest, "bad_status", "Pick Open, Accepted or False positive.");
}
