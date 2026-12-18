import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleCheck, Circle, Rocket } from "lucide-react";
import { panelClass } from "@/components/ui";

export interface StartStep {
  readonly done: boolean;
  readonly title: string;
  readonly detail: string;
  readonly href: string;
  readonly action: string;
}

/** First steps for a new workspace, in order. Hidden once every step is done. The next step to take is the one shown as a link. */
export function GettingStarted({ steps }: { readonly steps: readonly StartStep[] }): ReactNode {
  const left = steps.filter((step) => !step.done);
  if (!left.length) return null;
  const next = left[0];
  return (
    <section aria-labelledby="start-title" className={`mb-10 p-5 ${panelClass}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="start-title" className="flex items-center gap-2 font-semibold text-fg-1">
          <Rocket size={17} className="text-lamp-ink" aria-hidden="true" />
          Getting started
        </h2>
        <p className="text-sm text-fg-4">
          {steps.length - left.length} of {steps.length} done
        </p>
      </div>
      <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
        {steps.map((step) => {
          const isNext = step === next;
          const Icon = step.done ? CircleCheck : Circle;
          const body = (
            <>
              <Icon size={18} aria-hidden="true" className={`mt-0.5 shrink-0 ${step.done ? "text-ok" : "text-fg-4"}`} />
              <span className="min-w-0">
                <span className={`block font-semibold ${step.done ? "text-fg-3 line-through decoration-fg-5" : "text-fg-1"}`}>{step.title}</span>
                <span className="block text-sm text-fg-4">{step.detail}</span>
                {isNext ? (
                  <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-lamp-ink">
                    {step.action} <ArrowRight size={14} aria-hidden="true" />
                  </span>
                ) : null}
              </span>
            </>
          );
          return (
            <li key={step.title}>
              <Link
                href={step.href}
                aria-label={`${step.title}${step.done ? ", done" : ""}`}
                className={`flex h-full gap-3 rounded-lg p-3 transition-colors hover:bg-bg-6 ${isNext ? "bg-bg-6 shadow-[inset_0_0_0_1px_var(--lamp)]" : ""}`}
              >
                {body}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
