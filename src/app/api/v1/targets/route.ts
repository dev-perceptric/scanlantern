// GET /api/v1/targets lists targets. POST /api/v1/targets adds one: { "host": "example.com", "consent": true }.
import type { NextResponse } from "next/server";
import { HTTP, authenticate, badJson, jsonBody, ok, targetJson } from "@/lib/public-api";
import { addTarget } from "@/lib/public-api-ops";
import { getTarget, listTargets } from "@/lib/queries";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const targets = await listTargets(caller.workspaceId);
  return ok({ data: targets.map(targetJson) });
}

export async function POST(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const body = await jsonBody(request);
  if (!body) return badJson();
  const added = await addTarget(caller, body);
  if (!added.ok) return added.response;
  const target = await getTarget(caller.workspaceId, added.value);
  return ok({ data: target ? targetJson(target) : { id: added.value } }, HTTP.created);
}
