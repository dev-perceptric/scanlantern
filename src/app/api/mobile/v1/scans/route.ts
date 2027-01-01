// GET /api/mobile/v1/scans: recent scans, newest first. ?target_id= and ?limit=.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { ok, paging, scanJson } from "@/lib/public-api";
import { listScans, looksLikeId } from "@/lib/queries";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  if (!("workspace" in caller)) return caller;
  const url = new URL(request.url);
  const target = url.searchParams.get("target_id") ?? "";
  const scans = await listScans(caller.workspace.id, looksLikeId(target) ? target : undefined, paging(url).limit);
  return ok({ data: scans.map(scanJson) });
}
