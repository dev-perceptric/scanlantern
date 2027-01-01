// GET /api/mobile/v1/findings/:id: one problem with its fix steps, evidence, history, and whether a normal scan can check the fix.
import type { NextResponse } from "next/server";
import { mobileCaller } from "@/lib/mobile-api";
import { findingDetail } from "@/lib/mobile-data";
import { notFound, ok } from "@/lib/public-api";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "read");
  if (!("workspace" in caller)) return caller;
  const data = await findingDetail(caller, (await params).id);
  return data ? ok({ data }) : notFound("finding");
}
