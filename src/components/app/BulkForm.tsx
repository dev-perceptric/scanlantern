"use client";

import { useRef, useState, type ReactNode } from "react";
import { Download, ShieldCheck, Tag, X } from "lucide-react";
import { buttonClass, inputClass } from "../ui";

/**
 * Wraps the findings list. Each row has a checkbox named "id"; once one is picked, a bar
 * shows to accept the risk, add a tag, or export just those rows.
 */
export function BulkForm({ action, back, children }: { readonly action: (form: FormData) => Promise<void>; readonly back: string; readonly children: ReactNode }): ReactNode {
  const formRef = useRef<HTMLFormElement>(null);
  const opRef = useRef<HTMLInputElement>(null);
  /** Records which button sent the form; React's form actions don't pass the clicked button's value. */
  const pick = (op: string) => (): void => {
    if (opRef.current) opRef.current.value = op;
  };
  const [picked, setPicked] = useState<readonly string[]>([]);
  const boxes = (): readonly HTMLInputElement[] => [...(formRef.current?.querySelectorAll<HTMLInputElement>('input[name="id"]') ?? [])];
  const recount = (): void => setPicked(boxes().filter((box) => box.checked).map((box) => box.value));
  const setAll = (checked: boolean): void => {
    boxes()
      .filter((box) => box.checked !== checked)
      .forEach((box) => box.click()); // click() flips the box like a person would
    recount();
  };
  const exportPicked = (): void => {
    window.location.href = `/app/findings/export?${new URLSearchParams(picked.map((id) => ["id", id])).toString()}`;
  };
  const total = boxes().length;
  return (
    <form ref={formRef} action={action} onChange={recount}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="op" ref={opRef} defaultValue="" />
      <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-fg-4">
        <input type="checkbox" className="size-4" checked={picked.length > 0 && picked.length === total} onChange={(event) => setAll(event.target.checked)} />
        Pick all
      </label>
      {children}
      {picked.length ? (
        <div role="region" aria-label="Picked findings" className="sticky bottom-4 z-20 mt-4 flex flex-col gap-3 rounded-lg bg-bg-7 p-3 shadow-[0_12px_40px_rgb(0_0_0/0.35),inset_0_0_0_1px_var(--line-strong)] lg:flex-row lg:items-center">
          <span className="inline-flex items-center gap-2 px-1 font-semibold text-fg-1">
            <button type="button" onClick={() => setAll(false)} aria-label="Clear picks" className="rounded-full p-1 text-fg-4 hover:bg-bg-6 hover:text-fg-1">
              <X size={16} aria-hidden="true" />
            </button>
            {picked.length} picked
          </span>
          <div className="flex flex-1 flex-col gap-2 sm:flex-row">
            <input name="reason" placeholder="Why the risk is OK" aria-label="Why the risk is OK" maxLength={500} className={`${inputClass} sm:min-w-56`} />
            <button type="submit" onClick={pick("accept")} data-op="accept" className={buttonClass("primary")}>
              <ShieldCheck aria-hidden="true" />
              Accept risk
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input name="tag" placeholder="Tag" aria-label="Tag to add" maxLength={32} className={`${inputClass} sm:w-36`} />
            <button type="submit" onClick={pick("tag")} data-op="tag" className={buttonClass("shade")}>
              <Tag aria-hidden="true" />
              Add tag
            </button>
          </div>
          <button type="button" onClick={exportPicked} className={buttonClass("ghost")}>
            <Download aria-hidden="true" />
            Export picked
          </button>
        </div>
      ) : null}
    </form>
  );
}
