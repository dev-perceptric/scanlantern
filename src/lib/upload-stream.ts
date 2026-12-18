// Uploads go to a temp file on disk, never into memory, so files up to 2 GB don't fill the server's RAM.
// Each temp file is removed after its scan. A sweep clears any left behind by a crash.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import busboy from "busboy";

const UPLOAD_DIR = join(process.env.UPLOAD_DIR ?? tmpdir(), "scanlantern-uploads");
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;
const MAX_FIELD_BYTES = 65_536;
const MAX_FIELDS = 10;
const STALE_MS = 21_600_000;
const FILE_FIELD = "file";

export interface TempFile {
  readonly path: string;
  readonly size: number;
  readonly name: string;
}

export type Received =
  | { readonly ok: true; readonly file: TempFile | null; readonly fields: ReadonlyMap<string, string> }
  | { readonly ok: false; readonly reason: "too_large" | "bad_form" };

export const removeTemp = async (path: string): Promise<void> => {
  await rm(path, { force: true });
};

/** A fresh path in the upload folder. The folder is made on first use. */
export async function newTempPath(): Promise<string> {
  await mkdir(UPLOAD_DIR, { recursive: true, mode: DIR_MODE });
  return join(UPLOAD_DIR, randomUUID());
}

/** Removes temp files older than six hours: left behind when the server stopped mid-scan. */
export async function sweepOldUploads(now: number = Date.now()): Promise<void> {
  const names = await readdir(UPLOAD_DIR).catch((): readonly string[] => []);
  await Promise.all(
    names.map(async (name) => {
      const path = join(UPLOAD_DIR, name);
      const info = await stat(path).catch(() => null);
      if (info && now - info.mtimeMs > STALE_MS) await removeTemp(path);
    }),
  );
}

interface FileState {
  path: string | null;
  size: number;
  name: string;
  tooBig: boolean;
  badField: boolean;
  writing: Promise<void> | null;
}

/**
 * Reads a multipart upload. The "file" field streams to disk and stops at `limit` bytes.
 * Other fields come back as text, up to 64 KB each. The caller removes the temp file.
 */
export async function receiveMultipart(request: Request, limit: number): Promise<Received> {
  if (!request.body) return { ok: false, reason: "bad_form" };
  const fields = new Map<string, string>();
  const state: FileState = { path: null, size: 0, name: "", tooBig: false, badField: false, writing: null };
  const folder = await newTempPath();
  const parsed = await new Promise<boolean>((resolve) => {
    const parser = busboy({
      headers: Object.fromEntries(request.headers),
      limits: { files: 1, fileSize: limit, fields: MAX_FIELDS, fieldSize: MAX_FIELD_BYTES },
    });
    parser.on("file", (field, stream, info) => {
      if (field !== FILE_FIELD || state.path) {
        stream.resume();
        return;
      }
      state.path = folder;
      state.name = info.filename ?? "";
      stream.on("data", (chunk: Buffer) => {
        state.size += chunk.length;
      });
      stream.on("limit", () => {
        state.tooBig = true;
      });
      state.writing = pipeline(stream, createWriteStream(folder, { mode: FILE_MODE }));
    });
    parser.on("field", (field, value, info) => {
      if (info.valueTruncated) state.badField = true;
      fields.set(field, value);
    });
    parser.on("close", () => resolve(true));
    parser.on("error", () => resolve(false));
    // request.body is the web stream Node gives route handlers; fromWeb wants Node's own web stream type.
    Readable.fromWeb(request.body as unknown as NodeWebStream<Uint8Array>).on("error", () => resolve(false)).pipe(parser);
  });
  const written = await (state.writing ?? Promise.resolve()).then(
    () => true,
    () => false,
  );
  if (!parsed || !written || state.tooBig || state.badField) {
    await removeTemp(folder);
    return { ok: false, reason: state.tooBig ? "too_large" : "bad_form" };
  }
  return { ok: true, file: state.path ? { path: state.path, size: state.size, name: state.name } : null, fields };
}

export interface PostReply {
  readonly status: number;
  readonly body: string;
}

/** Sends a file from disk as the raw request body, with its length, so the receiver never has to hold it all. */
export async function postFile(url: string, file: TempFile, headers: Readonly<Record<string, string>>, timeoutMs: number): Promise<PostReply> {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: target.hostname,
        port: target.port || undefined,
        path: target.pathname,
        method: "POST",
        timeout: timeoutMs,
        headers: { ...headers, "content-type": "application/octet-stream", "content-length": String(file.size) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("The scan took too long.")));
    req.on("error", reject);
    createReadStream(file.path).on("error", (error) => req.destroy(error)).pipe(req);
  });
}
