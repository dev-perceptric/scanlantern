"use client";

import { useActionState, type ReactNode } from "react";
import { KeyRound, Plus } from "lucide-react";
import { createApiKey, type KeyState } from "@/app/app/api-actions";
import { API_ACCESS, API_ACCESS_LABEL } from "@/lib/public-api-labels";
import { Field, Notice, buttonClass, inputClass, panelClass } from "../ui";

const EMPTY: KeyState = {};

/** Makes a key and shows it right here, once. */
export function ApiKeyForm(): ReactNode {
  const [state, action, pending] = useActionState(createApiKey, EMPTY);
  return (
    <div className="space-y-4">
      {state.key ? (
        <Notice kind="ok">
          <span className="block font-semibold">Key "{state.name}" made. Copy it now: we only show it once.</span>
          <input readOnly value={state.key} aria-label="New API key" onFocus={(event) => event.currentTarget.select()} className={`${inputClass} mt-3 font-mono text-sm`} />
        </Notice>
      ) : null}
      {state.error ? <Notice kind="error">{state.error}</Notice> : null}
      <form action={action} className={`space-y-5 p-5 ${panelClass}`}>
        <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
          <Field label="Name" hint="Like the tool or script that will use it.">
            <input name="name" required maxLength={80} placeholder="Jira sync" className={inputClass} />
          </Field>
          <Field label="Can">
            <select name="access" defaultValue="read" className={inputClass}>
              {API_ACCESS.map((access) => (
                <option key={access} value={access}>{API_ACCESS_LABEL[access]}</option>
              ))}
            </select>
          </Field>
        </div>
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? <KeyRound aria-hidden="true" /> : <Plus aria-hidden="true" />}
          {pending ? "Making key" : "Make key"}
        </button>
      </form>
    </div>
  );
}
