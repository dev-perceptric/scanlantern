"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { FileUp, LoaderCircle } from "lucide-react";
import { Notice, buttonClass } from "@/components/ui";
import { importNessusFile, type NessusImportState } from "@/app/app/actions";
import type { ImportSummary } from "@/lib/nessus-import";

const START: NessusImportState = {};

const plural = (count: number, word: string): string => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

function Result({ fileName, summary }: { readonly fileName: string; readonly summary: ImportSummary }): ReactNode {
  return (
    <div className="space-y-4">
      {summary.targets.length ? (
        <Notice kind="ok">Imported {fileName} into {plural(summary.targets.length, "target")}.</Notice>
      ) : (
        <Notice kind="error">No host in {fileName} matched a target, so nothing was imported.</Notice>
      )}
      {summary.targets.length ? (
        <ul className="divide-y divide-bg-6 rounded-md bg-bg-6 text-sm">
          {summary.targets.map((target) => (
            <li key={target.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <Link href={`/app/findings?target=${target.id}`} className="sl-link font-mono">
                {target.host}
              </Link>
              <span className="text-fg-3">
                {plural(target.hosts, "host")}, {plural(target.found, "problem")}
                {target.fixed ? `, ${target.fixed} fixed since last time` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {summary.skippedCount ? (
        <div className="text-sm text-fg-3">
          <p>
            {plural(summary.skippedCount, "host")} matched no target and {summary.skippedCount === 1 ? "was" : "were"} left out. Add them as targets, or add the
            private network they&apos;re in on the <Link href="/app/agents" className="sl-link">Agents</Link> page, then import again:
          </p>
          <p className="mt-2 break-words font-mono text-xs text-fg-4">
            {summary.skipped.join(", ")}
            {summary.skippedCount > summary.skipped.length ? ", …" : ""}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Uploads a .nessus file and shows where its results went. */
export function NessusUpload({ disabled }: { readonly disabled: boolean }): ReactNode {
  const [state, action, pending] = useActionState(importNessusFile, START);
  return (
    <div className="space-y-5">
      {state.error ? <Notice kind="error">{state.error}</Notice> : null}
      {state.summary && state.fileName ? <Result fileName={state.fileName} summary={state.summary} /> : null}
      <form action={action} className="space-y-4">
        <input
          type="file"
          name="file"
          accept=".nessus,.xml"
          required
          disabled={disabled}
          aria-label=".nessus file"
          className="block w-full text-sm text-fg-3 rounded-md border border-dashed border-line-strong bg-bg-6/50 p-3 file:mr-4 file:rounded-sm file:border-0 file:bg-bg-5 file:px-4 file:py-2 file:font-semibold file:text-fg-1"
        />
        <button type="submit" disabled={disabled || pending} className={buttonClass("primary")}>
          {pending ? <LoaderCircle aria-hidden="true" className="sl-spin" /> : <FileUp aria-hidden="true" />}
          {pending ? "Importing…" : "Import file"}
        </button>
      </form>
    </div>
  );
}
