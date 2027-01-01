// GET /api/mobile/v1/scans/:id: one scan and the state of each step. The app asks again every few seconds while it runs.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { notFound, ok, scanJson } from "@/lib/public-api";
import { getScan, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  if (!("workspace" in caller)) return caller;
  const { id } = await params;
  const scan = looksLikeId(id) ? await getScan(caller.workspace.id, id) : undefined;
  return scan ? ok({ data: scanJson(scan) }) : notFound("scan");
}
