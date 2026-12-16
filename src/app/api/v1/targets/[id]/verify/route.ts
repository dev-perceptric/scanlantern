// POST /api/v1/targets/:id/verify: looks for the DNS record or file now. When found, the first scan starts.
import type { NextResponse } from "next/server";
import { authenticate, notFound, ok } from "@/lib/public-api";
import { verifyTarget } from "@/lib/public-api-ops";
import { looksLikeId } from "@/lib/queries";

export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  if (!looksLikeId(id)) return notFound("target");
  const checked = await verifyTarget(caller, id);
  if (!checked.ok) return checked.response;
  return ok({ data: { verified: checked.value, message: checked.value ? "Verified. The first scan has started." : "We couldn't find the proof yet. DNS changes can take a few minutes to show up." } });
}
