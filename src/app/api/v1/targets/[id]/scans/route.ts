// GET /api/v1/targets/:id/scans lists a target's scans. POST starts one: {} for every scan, or { "checks": ["ports", "ssl"] }.
import type { NextResponse } from "next/server";
import { HTTP, authenticate, badJson, jsonBody, notFound, ok, paging, scanJson } from "@/lib/public-api";
import { startScan } from "@/lib/public-api-ops";
import { getScan, getTarget, listScans, looksLikeId } from "@/lib/queries";

export async function GET(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  if (!looksLikeId(id) || !(await getTarget(caller.workspaceId, id))) return notFound("target");
  const scans = await listScans(caller.workspaceId, id, paging(new URL(request.url)).limit);
  return ok({ data: scans.map(scanJson) });
}

export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const { id } = await params;
  if (!looksLikeId(id)) return notFound("target");
  const body = await jsonBody(request);
  if (!body) return badJson();
  const started = await startScan(caller, id, body);
  if (!started.ok) return started.response;
  const scan = await getScan(caller.workspaceId, started.value);
  return ok({ data: scan ? scanJson(scan) : { id: started.value } }, HTTP.accepted);
}
