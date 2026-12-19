import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleCheck, Circle, Rocket } from "lucide-react";

export interface StartStep {
  readonly done: boolean;
  readonly title: string;
  readonly detail: string;
  readonly href: string;
  readonly action: string;
}

/** First steps for a new workspace, in order, as one compact bordered row. Hidden once every step is done. The next step to take is highlighted with its action. */
export function GettingStarted({ steps }: { readonly steps: readonly StartStep[] }): ReactNode {
  const left = steps.filter((step) => !step.done);
  if (!left.length) return null;
  const next = left[0];
  return (
    <section aria-labelledby="start-title" className="mb-8 overflow-hidden rounded-lg border border-line bg-bg-7">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-2.5">
        <h2 id="start-title" className="flex items-center gap-2 text-[13px] font-semibold text-fg-1">
          <Rocket size={15} className="text-lamp-ink" aria-hidden="true" />
          Getting started
          <span className="font-normal text-fg-4">
            {steps.length - left.length} of {steps.length} done
          </span>
        </h2>
        <Link href={next.href} className="inline-flex items-center gap-1.5 text-[13px] text-fg-3 hover:text-fg-1">
          <span className="text-fg-4">Next:</span> {next.detail}
          <span className="inline-flex items-center gap-1 font-semibold text-lamp-ink">
            {next.action} <ArrowRight size={14} aria-hidden="true" />
          </span>
        </Link>
      </div>
      <ol className="flex flex-wrap divide-x divide-line">
        {steps.map((step, index) => {
          const isNext = step === next;
          const Icon = step.done ? CircleCheck : Circle;
          return (
            <li key={step.title} className="min-w-[9rem] flex-1">
              <Link
                href={step.href}
                title={step.detail}
                aria-label={`${step.title}${step.done ? ", done" : ""}`}
                aria-current={isNext ? "step" : undefined}
                className={`flex h-full items-center gap-2 px-4 py-2.5 text-[13px] transition-colors hover:bg-bg-6 ${isNext ? "bg-bg-6 shadow-[inset_0_-2px_0_var(--lamp)]" : ""}`}
              >
                <Icon size={15} aria-hidden="true" className={`shrink-0 ${step.done ? "text-ok" : "text-fg-4"}`} />
                <span className="font-mono text-[12px] text-fg-5">{index + 1}</span>
                <span className={step.done ? "text-fg-4 line-through decoration-fg-5" : "font-medium text-fg-1"}>{step.title}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
