import type { ReactNode } from "react";
import { Clock, Lock } from "lucide-react";
import { STEP_ICON } from "@/components/icons";
import { IconTile } from "@/components/ui";
import type { Plan } from "@/lib/plans";
import { OPT_IN_STEPS, PICKABLE_STEPS, SCAN_INFO, STEP_LABEL, stepAllowed, stepsFor, type StepName } from "@/lib/scans";

function StepGlyph({ name }: { readonly name: StepName }): ReactNode {
  const Icon = STEP_ICON[name];
  return <Icon size={15} className="shrink-0 text-fg-4" aria-hidden="true" />;
}

/** A scan the plan doesn't include can't be picked. */
const locked = (name: StepName, plan: Plan): boolean => !stepAllowed(name, plan);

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
export function ScanCards({ checks, plan }: { readonly checks: readonly string[] | null; readonly plan: Plan }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {PICKABLE_STEPS.map((name) => {
        const info = SCAN_INFO[name];
        const off = locked(name, plan);
        const optIn = OPT_IN_STEPS.includes(name);
        return (
          <label
            key={name}
            className={`group relative flex gap-4 rounded-lg bg-bg-7 p-5 contour transition-[background-color,box-shadow] duration-[var(--dur-out)] has-[:checked]:bg-[color-mix(in_oklab,var(--lamp)_6%,var(--bg-7))] has-[:checked]:shadow-[0_0_0_1.5px_var(--lamp)] ${off ? "opacity-55" : "cursor-pointer hover:bg-bg-6 hover:duration-0"} ${optIn ? "md:col-span-2" : ""}`}
          >
            <IconTile icon={STEP_ICON[name]} tone={optIn ? "high" : "lamp"} />
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-3">
                <span className="block font-bold text-fg-1">{STEP_LABEL[name]}</span>
                <input type="checkbox" name="checks" value={name} defaultChecked={!off && picked.includes(name)} disabled={off} className="mt-1 size-[18px] shrink-0" />
              </span>
              <span className="mt-2 flex flex-wrap gap-1.5">
                {info.tags.map((tag) => (
                  <span key={tag} className="sl-chip">
                    {tag}
                  </span>
                ))}
              </span>
              <span className="mt-3 block text-sm text-fg-3">{info.text}</span>
              <span className="mt-3 flex items-center gap-1.5 text-xs text-fg-4">
                {off ? <Lock size={13} aria-hidden="true" /> : <Clock size={13} aria-hidden="true" />}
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
export function ScanChecklist({ checks, disabled, plan }: { readonly checks: readonly string[] | null; readonly disabled: boolean; readonly plan: Plan }): ReactNode {
  const picked = stepsFor(checks);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-fg-1">Scans to run</legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {PICKABLE_STEPS.map((name) => (
          <label key={name} className="flex items-center gap-2 text-sm text-fg-2">
            <input type="checkbox" name="checks" value={name} defaultChecked={!locked(name, plan) && picked.includes(name)} disabled={disabled || locked(name, plan)} className="size-4" />
            <StepGlyph name={name} />
            {STEP_LABEL[name]}
            {locked(name, plan) ? <Lock size={13} className="text-fg-4" aria-label="Paid plans" /> : null}
          </label>
        ))}
      </div>
      {plan.attack && !disabled ? (
        <div className="mt-3">
          <AttackConsent required={false} />
        </div>
      ) : null}
    </fieldset>
  );
}
