// POST /api/mobile/v1/findings/:id/comments: { note } adds a comment to a finding's history.
import type { NextResponse } from "next/server";
import { commentOnFinding } from "@/lib/finding-ops";
import { mobileCaller } from "@/lib/mobile-api";
import { findingDetail } from "@/lib/mobile-data";
import { HTTP, apiError, badJson, jsonBody, notFound, ok } from "@/lib/public-api";

export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "write");
  if (!("workspace" in caller)) return caller;
  const body = await jsonBody(request);
  if (!body) return badJson();
  const note = typeof body.note === "string" ? body.note : "";
  if (!note.trim()) return apiError(HTTP.badRequest, "empty_note", "Write a comment first.");
  const { id } = await params;
  const saved = await commentOnFinding({ workspaceId: caller.workspace.id, userId: caller.session.user.id, findingId: id, note });
  return saved ? ok({ data: await findingDetail(caller, id) }) : notFound("finding");
}
