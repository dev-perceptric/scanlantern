import type { ReactNode } from "react";
import { OPT_IN_STEPS, SCAN_INFO, STEP_LABEL, STEP_NAMES, stepsFor, type StepName } from "@/lib/scans";

/** A scan the plan doesn't include can't be picked. */
const locked = (name: StepName, attackAllowed: boolean): boolean => OPT_IN_STEPS.includes(name) && !attackAllowed;

/** The box that lets attack and API scans run. The server refuses them without it. */
export function AttackConsent({ required }: { readonly required: boolean }): ReactNode {
  return (
    <label className="flex items-start gap-3 text-sm text-fg-2">
      <input type="checkbox" name="attackOk" value="yes" required={required} className="mt-0.5 size-4 shrink-0" />
      <span>
        For attack and API scans: I own these sites and APIs or have written permission to test them, and I accept that these scans send attack requests, may
        submit forms and may create, change or delete data.
      </span>
    </label>
  );
}

/** Big cards for the first New Scan step: one checkbox per scan, with what it checks and how long it takes. */
export function ScanCards({ checks, attackAllowed }: { readonly checks: readonly string[] | null; readonly attackAllowed: boolean }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {STEP_NAMES.map((name) => {
        const info = SCAN_INFO[name];
        const off = locked(name, attackAllowed);
        const optIn = OPT_IN_STEPS.includes(name);
        return (
          <label
            key={name}
            className={`flex gap-4 rounded-lg bg-bg-7 p-5 contour transition-colors duration-[var(--dur-out)] has-[:checked]:shadow-[inset_0_0_0_1px_var(--lamp)] ${off ? "opacity-60" : "cursor-pointer hover:bg-bg-6 hover:duration-0"} ${optIn ? "md:col-span-2" : ""}`}
          >
            <input type="checkbox" name="checks" value={name} defaultChecked={!off && picked.includes(name)} disabled={off} className="mt-1 size-4 shrink-0" />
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
              <span className="mt-2 block text-xs text-fg-4">
                Takes {info.time.toLowerCase()} per target.{off ? " Upgrade to a paid plan to use it." : ""}{optIn && !off ? " You'll confirm you own the sites before it runs." : ""}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** A compact checkbox list of scans for schedule forms. */
export function ScanChecklist({ checks, disabled, attackAllowed }: { readonly checks: readonly string[] | null; readonly disabled: boolean; readonly attackAllowed: boolean }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <fieldset>
      <legend className="sl-label mb-2">Scans to run</legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {STEP_NAMES.map((name) => (
          <label key={name} className="flex items-center gap-2 text-sm text-fg-2">
            <input type="checkbox" name="checks" value={name} defaultChecked={picked.includes(name)} disabled={disabled || locked(name, attackAllowed)} className="size-4" />
            {STEP_LABEL[name]}
            {locked(name, attackAllowed) ? <span className="text-xs text-fg-4">Paid plans</span> : null}
          </label>
        ))}
      </div>
      {attackAllowed && !disabled ? (
        <div className="mt-3">
          <AttackConsent required={false} />
        </div>
      ) : null}
    </fieldset>
  );
}
