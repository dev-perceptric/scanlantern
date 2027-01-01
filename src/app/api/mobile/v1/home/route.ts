// GET /api/mobile/v1/home: the score, what to fix first and the latest scan.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { homeData } from "@/lib/mobile-data";
import { ok } from "@/lib/public-api";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  return "workspace" in caller ? ok(await homeData(caller)) : caller;
}
