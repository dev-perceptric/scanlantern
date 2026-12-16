// GET /api/v1/files lists file scans, newest first (?verdict=clean|risky|malicious, ?limit=, ?offset=).
// POST /api/v1/files scans an uploaded file and waits for the result. Send multipart/form-data with the file in "file".
import type { NextResponse } from "next/server";
import { audit } from "@/lib/auth";
import { readUpload, quotaError } from "@/lib/file-api";
import { FILE_VERDICTS, createFileScan, fileScanJson, getFileScan, isFileVerdict, listFileScans, runFileScan } from "@/lib/file-scans";
import { HTTP, apiError, authenticate, ok, paging } from "@/lib/public-api";

export async function GET(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "read");
  if (!("keyId" in caller)) return caller;
  const url = new URL(request.url);
  const verdict = url.searchParams.get("verdict");
  if (verdict && !isFileVerdict(verdict)) return apiError(HTTP.badRequest, "bad_verdict", `verdict must be one of ${FILE_VERDICTS.join(", ")}.`);
  const page = paging(url);
  const scans = await listFileScans(caller.workspaceId, { ...page, verdict: verdict && isFileVerdict(verdict) ? verdict : null });
  return ok({ data: scans.map(fileScanJson), next_offset: scans.length === page.limit ? page.offset + page.limit : null });
}

export async function POST(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const over = await quotaError(caller);
  if (over) return over;
  const upload = await readUpload(request, caller);
  if (!("data" in upload)) return upload;
  const id = await createFileScan({ workspaceId: caller.workspaceId, source: "api", fileName: upload.name, callbackUrl: upload.callbackUrl, metadata: upload.metadata, apiKeyId: caller.keyId, userId: caller.userId });
  await runFileScan(id, upload.data, upload.name);
  const scan = await getFileScan(caller.workspaceId, id);
  await audit(caller.workspaceId, caller.userId, "file.scan", { id, verdict: scan?.verdict ?? null, key: caller.keyId });
  if (!scan || scan.status === "failed") return ok({ data: scan ? fileScanJson(scan) : { id }, error: { code: "scan_failed", message: scan?.error ?? "The scan failed." } }, HTTP.unavailable);
  return ok({ data: fileScanJson(scan) });
}
