"use client";

import { useActionState, type ReactNode } from "react";
import { LoaderCircle, ScanSearch } from "lucide-react";
import { runToolAction, type ToolFormState } from "@/app/tools/actions";
import type { ToolId } from "@/lib/tools/catalog";
import { Notice, buttonClass } from "./ui";

const START: ToolFormState = { error: null };

/** The domain box on each free tool page. The server runs the check and opens the result page. */
export function ToolForm({ tool, placeholder, initial = "" }: { readonly tool: ToolId; readonly placeholder: string; readonly initial?: string }): ReactNode {
  const [state, action, pending] = useActionState(runToolAction, START);
  return (
    <div>
      <form action={action} className="sl-scanbar">
        <input type="hidden" name="tool" value={tool} />
        <label htmlFor={`tool-${tool}`} className="sr-only">
          Domain
        </label>
        <input id={`tool-${tool}`} name="host" defaultValue={initial} placeholder={placeholder} autoComplete="off" spellCheck={false} required />
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? <LoaderCircle aria-hidden="true" className="sl-spin" /> : <ScanSearch aria-hidden="true" />}
          {pending ? "Checking…" : "Check"}
        </button>
      </form>
      <div aria-live="polite">
        {state.error ? (
          <div className="mt-4">
            <Notice kind="error">{state.error}</Notice>
          </div>
        ) : null}
      </div>
    </div>
  );
}
