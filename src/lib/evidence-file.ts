// Streams a finished evidence pack's ZIP from the shared folder. Used by the app download and the API.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { EVIDENCE_DIR, type PackRow } from "./evidence";

const NOT_FOUND = 404;
const GONE = 410;

/** The ZIP as a download, or a plain error when the pack isn't ready or its file is gone. */
export async function packDownload(pack: PackRow | undefined): Promise<Response> {
  if (!pack) return new Response("Not found", { status: NOT_FOUND });
  if (pack.status === "expired") return new Response("This pack expired. Make a new one.", { status: GONE });
  if (pack.status !== "ready" || !pack.fileName) return new Response("This pack isn't ready.", { status: NOT_FOUND });
  const path = join(EVIDENCE_DIR, `${pack.id}.zip`);
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return new Response("This pack's file is gone. Make a new one.", { status: GONE });
  // Readable.toWeb gives a web ReadableStream of the file's bytes.
  const body = Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: {
      "content-type": "application/zip",
      "content-length": String(info.size),
      "content-disposition": `attachment; filename="${pack.fileName}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
