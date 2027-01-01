// GET /api/mobile/v1/targets/:id: one target.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { notFound, ok, targetJson } from "@/lib/public-api";
import { getTarget, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  if (!("workspace" in caller)) return caller;
  const { id } = await params;
  const target = looksLikeId(id) ? await getTarget(caller.workspace.id, id) : undefined;
  return target ? ok({ data: targetJson(target) }) : notFound("target");
}
