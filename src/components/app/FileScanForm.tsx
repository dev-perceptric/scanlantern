"use client";

import { useRouter } from "next/navigation";
import { fileSizeLabel } from "@/lib/plans";
import { useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { FileScan, LoaderCircle, Upload } from "lucide-react";
import { Notice, buttonClass } from "../ui";

type Reply = { readonly id?: string; readonly error?: string | null; readonly status?: string };

/** Pick or drop a file, send it, then open its result. */
export function FileScanForm({ maxMb }: { readonly maxMb: number }): ReactNode {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const pick = (chosen: File | null | undefined): void => {
    setError(null);
    setFile(chosen ?? null);
  };

  const scan = async (): Promise<void> => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/app/files/upload", { method: "POST", body: form }).catch(() => null);
    const reply: Reply = response ? await response.json().catch(() => ({ error: "The server sent back something we couldn't read." })) : { error: "Couldn't reach the server. Check your connection." };
    setBusy(false);
    if (reply.id) {
      router.push(`/app/files/${reply.id}`);
      return;
    }
    setError(reply.error ?? "The scan failed.");
  };

  const drop = (event: DragEvent<HTMLLabelElement>): void => {
    event.preventDefault();
    setOver(false);
    pick(event.dataTransfer.files[0]);
  };

  return (
    <div className="space-y-4">
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${over ? "border-lamp bg-bg-6" : "border-line-strong bg-bg-7"}`}
      >
        <Upload size={28} aria-hidden="true" className="text-lamp-ink" />
        <span className="font-semibold text-fg-1">{file ? file.name : "Drop a file here, or click to pick one"}</span>
        <span className="text-sm text-fg-4">Any file type, up to {fileSizeLabel(maxMb)}. We scan it and throw the file away. Only the result is kept.</span>
        <input type="file" className="sr-only" onChange={(event: ChangeEvent<HTMLInputElement>) => pick(event.target.files?.[0])} />
      </label>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <button type="button" disabled={!file || busy} onClick={() => void scan()} className={buttonClass("primary")}>
        {busy ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <FileScan aria-hidden="true" />}
        {busy ? "Scanning" : "Scan file"}
      </button>
    </div>
  );
}
