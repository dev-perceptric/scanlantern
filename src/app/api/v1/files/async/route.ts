// POST /api/v1/files/async takes an upload like POST /api/v1/files, answers 202 at once, and scans in the background.
// Get the result from GET /api/v1/files/:id, or send a "callback" URL to have it posted to you.
import { after, type NextResponse } from "next/server";
import { audit } from "@/lib/auth";
import { readUpload, quotaError } from "@/lib/file-api";
import { createFileScan, fileScanJson, getFileScan, runFileScan } from "@/lib/file-scans";
import { HTTP, authenticate, ok } from "@/lib/public-api";

export async function POST(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const over = await quotaError(caller);
  if (over) return over;
  const upload = await readUpload(request, caller);
  if (!("data" in upload)) return upload;
  const id = await createFileScan({ workspaceId: caller.workspaceId, source: "api", fileName: upload.name, callbackUrl: upload.callbackUrl, metadata: upload.metadata, apiKeyId: caller.keyId, userId: caller.userId });
  after(async () => {
    await runFileScan(id, upload.data, upload.name);
    await audit(caller.workspaceId, caller.userId, "file.scan", { id, async: true, key: caller.keyId });
  });
  const scan = await getFileScan(caller.workspaceId, id);
  return ok({ data: scan ? fileScanJson(scan) : { id } }, HTTP.accepted);
}
