// The checks shared by the file scan API routes: quota, size, and reading the upload.
import type { NextResponse } from "next/server";
import { cleanCallback, cleanMetadata, cleanName, fileQuota, maxBytes } from "./file-scans";
import { fileSizeLabel } from "./plans";
import { HTTP, apiError, type ApiCaller } from "./public-api";
import { receiveMultipart, removeTemp, sweepOldUploads, type TempFile } from "./upload-stream";

const BYTES_PER_MB = 1_048_576;
// Room for the multipart boundaries and the other form fields around the file.
const FORM_OVERHEAD = 65_536;

export interface Upload {
  readonly file: TempFile;
  readonly callbackUrl: string | null;
  readonly metadata: Readonly<Record<string, string>>;
}

/** Refuses the request when this month's file scans are used up. */
export async function quotaError(caller: ApiCaller): Promise<NextResponse | null> {
  const quota = await fileQuota(caller.workspaceId, caller.plan);
  if (quota.used < quota.limit) return null;
  return apiError(HTTP.tooMany, "quota", `This workspace used all ${quota.limit.toLocaleString("en-US")} file scans for this month. Upgrade or wait for next month.`);
}

const tooBig = (caller: ApiCaller): NextResponse =>
  apiError(HTTP.tooLarge, "too_large", `Files can be up to ${fileSizeLabel(caller.plan.fileMb)} on the ${caller.plan.name} plan.`);

/** Reads a multipart upload: the file in "file", and optional "callback" and "metadata" fields. */
export async function readUpload(request: Request, caller: ApiCaller): Promise<Upload | NextResponse> {
  const limit = maxBytes(caller.plan);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit + FORM_OVERHEAD) return tooBig(caller);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    return apiError(HTTP.badRequest, "bad_upload", "Send the file as multipart/form-data in a field called \"file\".");
  }
  await sweepOldUploads();
  const received = await receiveMultipart(request, limit);
  if (!received.ok) return received.reason === "too_large" ? tooBig(caller) : apiError(HTTP.badRequest, "bad_upload", "Send the file as multipart/form-data in a field called \"file\".");
  if (!received.file) return apiError(HTTP.badRequest, "bad_upload", "Send the file as multipart/form-data in a field called \"file\".");
  const file: TempFile = { ...received.file, name: cleanName(received.file.name) || "upload" };
  const metadata = cleanMetadata(received.fields.get("metadata") ?? null);
  const callback = await cleanCallback(received.fields.get("callback") ?? null);
  if (!metadata.ok) {
    await removeTemp(file.path);
    return apiError(HTTP.badRequest, "bad_metadata", metadata.error);
  }
  if (!callback.ok) {
    await removeTemp(file.path);
    return apiError(HTTP.badRequest, "bad_callback", callback.error);
  }
  return { file, callbackUrl: callback.value, metadata: metadata.value };
}

export const megabytes = (bytes: number): number => Math.round(bytes / BYTES_PER_MB);
