// GET /api/v1/evidence/:id returns one pack. Poll it until status is ready or failed, then fetch download_url with the same key.
import type { NextResponse } from "next/server";
import { getPack, packJson, packUrl } from "@/lib/evidence";
import { authenticate, notFound, ok } from "@/lib/public-api";
import { looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const pack = looksLikeId(id) ? await getPack(caller.workspaceId, id) : undefined;
  return pack ? ok({ data: packJson(pack, packUrl(pack)) }) : notFound("evidence pack");
}
