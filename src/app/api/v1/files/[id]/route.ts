// GET /api/v1/files/:id returns one file scan. Poll it after /files/async or /files/fetch until status is done or failed.
import type { NextResponse } from "next/server";
import { fileScanJson, getFileScan } from "@/lib/file-scans";
import { authenticate, notFound, ok } from "@/lib/public-api";
import { looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  const scan = looksLikeId(id) ? await getFileScan(caller.workspaceId, id) : undefined;
  return scan ? ok({ data: fileScanJson(scan) }) : notFound("file scan");
}
