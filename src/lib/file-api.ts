// The checks shared by the file scan API routes: quota, size, and reading the upload.
import type { NextResponse } from "next/server";
import { cleanCallback, cleanMetadata, cleanName, fileQuota, maxBytes } from "./file-scans";
import { HTTP, apiError, type ApiCaller } from "./public-api";

const BYTES_PER_MB = 1_048_576;
// Room for the multipart boundaries and the other form fields around the file.
const FORM_OVERHEAD = 65_536;

export interface Upload {
  readonly name: string;
  readonly data: Uint8Array<ArrayBuffer>;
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
  apiError(HTTP.tooLarge, "too_large", `Files can be up to ${caller.plan.fileMb} MB on the ${caller.plan.name} plan.`);

/** Reads a multipart upload: the file in "file", and optional "callback" and "metadata" fields. */
export async function readUpload(request: Request, caller: ApiCaller): Promise<Upload | NextResponse> {
  const limit = maxBytes(caller.plan);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit + FORM_OVERHEAD) return tooBig(caller);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    return apiError(HTTP.badRequest, "bad_upload", "Send the file as multipart/form-data in a field called \"file\".");
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) return apiError(HTTP.badRequest, "bad_upload", "Send the file as multipart/form-data in a field called \"file\".");
  if (file.size > limit) return tooBig(caller);
  const metadata = cleanMetadata(form.get("metadata"));
  if (!metadata.ok) return apiError(HTTP.badRequest, "bad_metadata", metadata.error);
  const callback = await cleanCallback(form.get("callback"));
  if (!callback.ok) return apiError(HTTP.badRequest, "bad_callback", callback.error);
  return { name: cleanName(file.name) || "upload", data: new Uint8Array(await file.arrayBuffer()), callbackUrl: callback.value, metadata: metadata.value };
}

export const megabytes = (bytes: number): number => Math.round(bytes / BYTES_PER_MB);
