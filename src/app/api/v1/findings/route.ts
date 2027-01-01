// GET /api/v1/findings: problems found, worst first. Filters: status, severity, target_id, tag. Paging: limit (up to 200) and offset.
import type { NextResponse } from "next/server";
import { findingsPage } from "@/lib/findings-page";
import { authenticate } from "@/lib/public-api";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  return "keyId" in caller ? findingsPage(caller.workspaceId, new URL(request.url)) : caller;
}
