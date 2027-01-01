// GET /api/mobile/v1/targets: every target with its grade and open problems.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { ok, targetJson } from "@/lib/public-api";
import { listTargets } from "@/lib/queries";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  return "workspace" in caller ? ok({ data: (await listTargets(caller.workspace.id)).map(targetJson) }) : caller;
}
