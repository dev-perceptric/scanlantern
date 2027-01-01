// GET /api/mobile/v1/findings: problems, worst first. Same filters and paging as the public API.
import type { NextResponse } from "next/server";
import { findingsPage } from "@/lib/findings-page";
import { mobileCaller } from "@/lib/mobile-api";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  return "workspace" in caller ? findingsPage(caller.workspace.id, new URL(request.url)) : caller;
}
