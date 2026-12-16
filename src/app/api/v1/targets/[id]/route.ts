// GET /api/v1/targets/:id: one target, with its verification record while it isn't verified.
import type { NextResponse } from "next/server";
import { authenticate, notFound, ok, targetJson } from "@/lib/public-api";
import { getTarget, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const target = looksLikeId(id) ? await getTarget(caller.workspaceId, id) : undefined;
  return target ? ok({ data: targetJson(target) }) : notFound("target");
}
