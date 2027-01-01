// POST /api/mobile/v1/targets/:id/scans starts the default scan, or returns the one already queued or running. Attack scans need consent on the web, so the body is ignored.
import type { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { mobileCaller } from "@/lib/mobile-api";
import { HTTP, notFound, ok, scanJson } from "@/lib/public-api";
import { startScan } from "@/lib/public-api-ops";
import { getScan, looksLikeId } from "@/lib/queries";

/** The target's queued or running scan as JSON, if it has one. */
async function activeScan(workspaceId: string, targetId: string): Promise<Record<string, unknown> | undefined> {
  const [row] = await sql`select id from scans where target_id = ${targetId} and workspace_id = ${workspaceId} and status in ('queued','running')`;
  const scan = row ? await getScan(workspaceId, String(row.id)) : undefined;
  return scan ? scanJson(scan) : undefined;
}

export async function POST(request: Request, { params }: { readonly params: Promise<{ readonly id: string }> }): Promise<NextResponse> {
  const caller = await mobileCaller(request, "write");
  if (!("workspace" in caller)) return caller;
  const { id } = await params;
  const workspaceId = caller.workspace.id;
  if (!looksLikeId(id)) return notFound("target");
  const running = await activeScan(workspaceId, id);
  if (running) return ok({ data: running });
  const started = await startScan({ workspaceId, userId: caller.session.user.id, plan: caller.plan, ip: caller.ip }, id, {});
  if (!started.ok) {
    const raced = started.response.status === HTTP.conflict ? await activeScan(workspaceId, id) : undefined;
    return raced ? ok({ data: raced }) : started.response;
  }
  const scan = await getScan(workspaceId, started.value);
  return scan ? ok({ data: scanJson(scan) }, HTTP.accepted) : notFound("scan");
}
