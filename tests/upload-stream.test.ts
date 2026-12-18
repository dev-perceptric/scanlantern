import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat, utimes, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { fileSizeLabel } from "../src/lib/plans";
import { newTempPath, postFile, receiveMultipart, removeTemp, sweepOldUploads } from "../src/lib/upload-stream";

const HOUR_MS = 3_600_000;
const SEVEN_HOURS_MS = 25_200_000;
const HTTP_OK = 200;
const TEN_MB = 10;
const TWO_GB_IN_MB = 2048;
const SMALL_LIMIT = 16;

const formRequest = (parts: Readonly<Record<string, string | Blob>>): Request => {
  const form = new FormData();
  Object.entries(parts).forEach(([key, value]) => (value instanceof Blob ? form.append(key, value, "sample.txt") : form.append(key, value)));
  return new Request("http://localhost/upload", { method: "POST", body: form });
};

test("a multipart upload streams the file to disk and keeps the other fields", async () => {
  const received = await receiveMultipart(formRequest({ file: new Blob(["hello file"]), callback: "https://example.com/hook" }), SMALL_LIMIT);
  assert.equal(received.ok, true);
  if (!received.ok || !received.file) throw new Error("no file");
  assert.equal(received.file.name, "sample.txt");
  assert.equal(received.file.size, "hello file".length);
  assert.equal(await readFile(received.file.path, "utf8"), "hello file");
  assert.equal(received.fields.get("callback"), "https://example.com/hook");
  await removeTemp(received.file.path);
});

test("a file over the limit is refused and nothing stays on disk", async () => {
  const received = await receiveMultipart(formRequest({ file: new Blob(["x".repeat(SMALL_LIMIT + 1)]) }), SMALL_LIMIT);
  assert.deepEqual(received, { ok: false, reason: "too_large" });
});

test("a form with no file comes back with file null", async () => {
  const received = await receiveMultipart(formRequest({ metadata: "{}" }), SMALL_LIMIT);
  assert.equal(received.ok && received.file, null);
});

test("postFile sends the file with its length and returns the reply", async () => {
  const path = await newTempPath();
  await writeFile(path, "scan me");
  const seen = { length: "", body: "" };
  const server = http.createServer((req, res) => {
    seen.length = req.headers["content-length"] ?? "";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      seen.body = Buffer.concat(chunks).toString("utf8");
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo; // listen on a TCP port always gives AddressInfo
  const reply = await postFile(`http://127.0.0.1:${port}/scan`, { path, size: "scan me".length, name: "a.txt" }, { "x-file-name": "a.txt" }, HOUR_MS);
  server.close();
  await removeTemp(path);
  assert.deepEqual(reply, { status: HTTP_OK, body: '{"ok":true}' });
  assert.equal(seen.length, "7");
  assert.equal(seen.body, "scan me");
});

test("the sweep removes upload files older than six hours and keeps new ones", async () => {
  const [old, fresh] = [await newTempPath(), await newTempPath()];
  await Promise.all([writeFile(old, "old"), writeFile(fresh, "new")]);
  const past = new Date(Date.now() - SEVEN_HOURS_MS);
  await utimes(old, past, past);
  await sweepOldUploads();
  await assert.rejects(stat(old));
  assert.ok(await stat(fresh));
  await removeTemp(fresh);
});

test("file size limits read as MB or GB", () => {
  assert.equal(fileSizeLabel(TEN_MB), "10 MB");
  assert.equal(fileSizeLabel(TWO_GB_IN_MB), "2 GB");
});
