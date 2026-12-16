// POST /api/v1/files/fetch downloads a file from a public URL and scans it in the background.
// Body: { "url": "https://...", "callback": "https://...", "metadata": { ... } }. Answers 202.
import { after, type NextResponse } from "next/server";
import { audit } from "@/lib/auth";
import { quotaError } from "@/lib/file-api";
import { checkSourceUrl, cleanCallback, cleanMetadata, createFileScan, downloadForScan, failFileScan, fileScanJson, getFileScan, maxBytes, runFileScan } from "@/lib/file-scans";
import { HTTP, apiError, authenticate, badJson, jsonBody, ok } from "@/lib/public-api";

export async function POST(request: Request): Promise<NextResponse> {
  const caller = await authenticate(request, "write");
  if (!("keyId" in caller)) return caller;
  const body = await jsonBody(request);
  if (!body) return badJson();
  const source = await checkSourceUrl(body.url);
  if (!source.ok) return apiError(HTTP.badRequest, "bad_url", source.error);
  const metadata = cleanMetadata(body.metadata);
  if (!metadata.ok) return apiError(HTTP.badRequest, "bad_metadata", metadata.error);
  const callback = await cleanCallback(body.callback);
  if (!callback.ok) return apiError(HTTP.badRequest, "bad_callback", callback.error);
  const over = await quotaError(caller);
  if (over) return over;
  const fileName = new URL(source.value).pathname.split("/").pop() ?? "";
  const id = await createFileScan({ workspaceId: caller.workspaceId, source: "url", fileName, sourceUrl: source.value, callbackUrl: callback.value, metadata: metadata.value, apiKeyId: caller.keyId, userId: caller.userId });
  after(async () => {
    const download = await downloadForScan(source.value, maxBytes(caller.plan)).catch((error: unknown) => (error instanceof Error ? error : new Error(String(error))));
    if (download instanceof Error) {
      await failFileScan(id, `Couldn't download the file: ${download.message}`);
      return;
    }
    await runFileScan(id, download.bytes, download.name);
    await audit(caller.workspaceId, caller.userId, "file.scan", { id, url: source.value, key: caller.keyId });
  });
  const scan = await getFileScan(caller.workspaceId, id);
  return ok({ data: scan ? fileScanJson(scan) : { id } }, HTTP.accepted);
}
