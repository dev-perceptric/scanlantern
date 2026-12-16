// GET /api/v1/findings/:id: one problem with its fix steps, evidence and scores.
import type { NextResponse } from "next/server";
import { authenticate, findingJson, notFound, ok } from "@/lib/public-api";
import { getFinding, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const finding = looksLikeId(id) ? await getFinding(caller.workspaceId, id) : undefined;
  return finding ? ok({ data: findingJson(finding) }) : notFound("finding");
}
