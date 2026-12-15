import type { ReactNode } from "react";
import { SCAN_INFO, STEP_LABEL, STEP_NAMES, stepsFor } from "@/lib/scans";

/** Big cards for the first New Scan step: one checkbox per scan, with what it checks and how long it takes. */
export function ScanCards({ checks }: { readonly checks: readonly string[] | null }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {STEP_NAMES.map((name) => {
        const info = SCAN_INFO[name];
        return (
          <label
            key={name}
            className="flex cursor-pointer gap-4 rounded-lg bg-bg-7 p-5 contour transition-colors duration-[var(--dur-out)] hover:bg-bg-6 hover:duration-0 has-[:checked]:shadow-[inset_0_0_0_1px_var(--lamp)]"
          >
            <input type="checkbox" name="checks" value={name} defaultChecked={picked.includes(name)} className="mt-1 size-4 shrink-0" />
            <span className="min-w-0">
              <span className="block font-semibold text-fg-1">{STEP_LABEL[name]}</span>
              <span className="mt-2 flex flex-wrap gap-1.5">
                {info.tags.map((tag) => (
                  <span key={tag} className="sl-chip">
                    {tag}
                  </span>
                ))}
              </span>
              <span className="mt-3 block text-sm text-fg-3">{info.text}</span>
              <span className="mt-2 block text-xs text-fg-4">Takes {info.time.toLowerCase()} per target.</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** A compact checkbox list of scans for schedule forms. */
export function ScanChecklist({ checks, disabled }: { readonly checks: readonly string[] | null; readonly disabled: boolean }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <fieldset>
      <legend className="sl-label mb-2">Scans to run</legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {STEP_NAMES.map((name) => (
          <label key={name} className="flex items-center gap-2 text-sm text-fg-2">
            <input type="checkbox" name="checks" value={name} defaultChecked={picked.includes(name)} disabled={disabled} className="size-4" />
            {STEP_LABEL[name]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
