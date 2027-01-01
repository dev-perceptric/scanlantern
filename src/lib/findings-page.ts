// One page of findings as JSON, for the public API and the phone app.
import type { NextResponse } from "next/server";
import { SEVERITIES, STATUSES } from "./findings";
import { HTTP, apiError, findingJson, ok, paging } from "./public-api";
import { listFindings, looksLikeId } from "./queries";

/** Filters: status, severity, target_id, tag. Paging: limit and offset. */
export async function findingsPage(workspaceId: string, url: URL): Promise<NextResponse> {
  const query = (name: string): string => url.searchParams.get(name) ?? "";
  const status = STATUSES.find((value) => value === query("status"));
  const severity = SEVERITIES.find((value) => value === query("severity"));
  if (query("status") && !status) return apiError(HTTP.badRequest, "bad_status", `status must be one of ${STATUSES.join(", ")}.`);
  if (query("severity") && !severity) return apiError(HTTP.badRequest, "bad_severity", `severity must be one of ${SEVERITIES.join(", ")}.`);
  const { limit, offset } = paging(url);
  const rows = await listFindings(workspaceId, {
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
