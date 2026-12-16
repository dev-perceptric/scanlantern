// GET /api/v1/findings: problems found, worst first. Filters: status, severity, target_id, tag. Paging: limit (up to 200) and offset.
import type { NextResponse } from "next/server";
import { STATUSES, SEVERITIES } from "@/lib/findings";
import { HTTP, apiError, authenticate, findingJson, ok, paging } from "@/lib/public-api";
import { listFindings, looksLikeId } from "@/lib/queries";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const url = new URL(request.url);
  const query = (name: string): string => url.searchParams.get(name) ?? "";
  const status = STATUSES.find((value) => value === query("status"));
  const severity = SEVERITIES.find((value) => value === query("severity"));
  if (query("status") && !status) return apiError(HTTP.badRequest, "bad_status", `status must be one of ${STATUSES.join(", ")}.`);
  if (query("severity") && !severity) return apiError(HTTP.badRequest, "bad_severity", `severity must be one of ${SEVERITIES.join(", ")}.`);
  const { limit, offset } = paging(url);
  const rows = await listFindings(caller.workspaceId, {
    status,
    severity,
    targetId: looksLikeId(query("target_id")) ? query("target_id") : undefined,
    tag: query("tag") || undefined,
    limit: limit + 1,
    offset,
  });
  const more = rows.length > limit;
  return ok({ data: rows.slice(0, limit).map(findingJson), next_offset: more ? offset + limit : null });
}
