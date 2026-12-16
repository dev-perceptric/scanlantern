// GET /api/v1/scans/:id: one scan and the state of each step. Poll it until status is done or failed.
import type { NextResponse } from "next/server";
import { authenticate, notFound, ok, scanJson } from "@/lib/public-api";
import { getScan, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const scan = looksLikeId(id) ? await getScan(caller.workspaceId, id) : undefined;
  return scan ? ok({ data: scanJson(scan) }) : notFound("scan");
}
