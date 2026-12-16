// GET /api/v1/scans: recent scans, newest first. ?target_id= and ?limit= (up to 200).
import type { NextResponse } from "next/server";
import { authenticate, ok, paging, scanJson } from "@/lib/public-api";
import { listScans, looksLikeId } from "@/lib/queries";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const url = new URL(request.url);
  const target = url.searchParams.get("target_id") ?? "";
  const scans = await listScans(caller.workspaceId, looksLikeId(target) ? target : undefined, paging(url).limit);
  return ok({ data: scans.map(scanJson) });
}
